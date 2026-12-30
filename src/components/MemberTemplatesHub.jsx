import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Dumbbell,
  Eye,
  Layers,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  WEEKLY_PLANS_CATALOG,
  normalizeExerciseText,
  resolveScheduledTemplateEntry,
  splitCustomTemplatesAndPrograms,
} from '../data/weeklyPlansCatalog';
import { getMexicoDateString } from '../utils/memberEnrich';

const DAY_SHORT_CODE = {
  lun: 'Lun',
  mar: 'Mar',
  mie: 'Mié',
  jue: 'Jue',
  vie: 'Vie',
  sab: 'Sáb',
  dom: 'Dom',
};

const BAR_GRADIENTS = [
  'from-[#DC2626] to-[#EF4444]',
  'from-orange-500 to-amber-400',
  'from-rose-500 to-orange-400',
];

function computeCurrentWeekDatesByKey(todayISO = '') {
  const map = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayISO || ''))) return map;
  const anchor = new Date(`${todayISO}T18:00:00.000Z`);
  if (!Number.isFinite(anchor.getTime())) return map;
  const jsDay = anchor.getUTCDay();
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const keys = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
  keys.forEach((key, idx) => {
    const d = new Date(anchor.getTime() + (mondayOffset + idx) * 86400000);
    map[key] = getMexicoDateString(d);
  });
  return map;
}

function normalizeWeekKeySafe(raw = '', dayLabel = '') {
  const norm = String(raw || dayLabel || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (norm.includes('lun')) return 'lun';
  if (norm.includes('mar')) return 'mar';
  if (norm.includes('mie') || norm.includes('wed')) return 'mie';
  if (norm.includes('jue') || norm.includes('thu')) return 'jue';
  if (norm.includes('vie') || norm.includes('fri')) return 'vie';
  if (norm.includes('sab') || norm.includes('sat')) return 'sab';
  if (norm.includes('dom') || norm.includes('sun')) return 'dom';
  return 'lun';
}

export default function MemberTemplatesHub({
  tenantBrandName = 'Black Horse',
  effectiveGymName = 'Black Horse',
  currentMemberId = '',
  realTodayKey = 'lun',
  todayISO = '',
  activeCustomWeekShortKey = 'lun',
  editingWeekDayKey = null,
  useCustomWeek = false,
  customTemplates = [],
  customWeekSchedule = {},
  readyGymTemplates = [],
  sharedRoutines = [],
  sharedRoutinesErrorMsg = '',
  isLoadingSharedRoutines = false,
  usingSharedRoutineId = '',
  deletingSharedRoutineId = '',
  machinesList = [],
  remoteExercises = [],
  isSavingTemplate = false,
  checkedInDates = [],
  memberCompletedDays = {},
  completedDayKeysToday = [],
  completedSignaturesToday = [],
  isTodayWorkoutDoneGlobal = false,
  plantillasCatalogTab = 'semana',
  explorarCatalogMode = 'planes',
  plantillasSearchQuery = '',
  plantillasDaysFilter = 'todos',
  plantillasFocusFilter = 'todos',
  plantillasErrorMsg = '',
  plantillasToastMsg = '',
  isFloatingWorkoutBarVisible = false,
  isFocusWorkoutMode = false,
  customWeekDays = [],
  computeMuscleDistributionPct,
  buildRoutineSignature,
  resolveExerciseWithAliases,
  onChangePlantillasTab,
  onChangeExplorarMode,
  onChangeSearchQuery,
  onChangeDaysFilter,
  onChangeFocusFilter,
  onSetToastMsg,
  onSelectWeekDay,
  onToggleUseCustomWeek,
  onOpenWeekPicker,
  onOpenCreateTemplate,
  onOpenEditTemplate,
  onOpenDayEditor,
  onShareWeeklySchedule,
  onShareSavedProgram,
  onShareCustomTemplate,
  onDeleteCustomTemplate,
  onSaveCustomTemplates,
  onTrainAssignedDay,
  onUseTemplateToday,
  onPreviewTemplate,
  onAssignTemplateToDay,
  onApplyWeeklyPlan,
  onSaveWeeklyProgram,
  onApplySavedWeeklyProgram,
  onApplySharedWeekly,
  onSaveSharedWeekly,
  onDeleteSharedRoutine,
  onApplyCloudWeekly,
  onUseSharedRoutine,
  onImportSingleDayToWeek,
  onLoadSharedRoutines,
}) {
  const [openMenuTplId, setOpenMenuTplId] = useState(null);
  const [assignMenuTplId, setAssignMenuTplId] = useState(null);
  const [programPreview, setProgramPreview] = useState(null);
  const [expandedDayIdx, setExpandedDayIdx] = useState(0);
  const [lastViewedProgramDayIndex, setLastViewedProgramDayIndex] = useState(0);
  const [confirmFullReplace, setConfirmFullReplace] = useState(false);
  const [isApplyingProgram, setIsApplyingProgram] = useState(false);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [importSourceDayIdx, setImportSourceDayIdx] = useState(0);
  const [importTargetWeekKey, setImportTargetWeekKey] = useState('');
  const [hubActionToast, setHubActionToast] = useState(null);

  useEffect(() => {
    if (!hubActionToast) return undefined;
    const timer = setTimeout(() => setHubActionToast(null), 5000);
    return () => clearTimeout(timer);
  }, [hubActionToast]);

  const activeTab = ['semana', 'mis', 'explorar'].includes(plantillasCatalogTab)
    ? plantillasCatalogTab
    : 'semana';

  const catalogForPlans = useMemo(
    () =>
      Array.isArray(remoteExercises) && remoteExercises.length > 0
        ? remoteExercises
        : machinesList,
    [remoteExercises, machinesList]
  );

  const { programs: savedWeeklyPrograms, singletons: savedSingleTemplates } = useMemo(
    () => splitCustomTemplatesAndPrograms(customTemplates),
    [customTemplates]
  );

  const weekIsoByKey = useMemo(() => computeCurrentWeekDatesByKey(todayISO), [todayISO]);
  const checkedInSet = useMemo(() => new Set(checkedInDates || []), [checkedInDates]);

  const summaryDayKey = normalizeWeekKeySafe(editingWeekDayKey || activeCustomWeekShortKey || 'lun');
  const summaryDayMeta =
    customWeekDays.find((d) => d.key === summaryDayKey) ||
    customWeekDays[0] || { key: 'lun', pill: 'Lun', label: 'Lunes' };

  const resolveDayAssignedTemplate = (weekKey) => {
    const assignedId = customWeekSchedule?.[weekKey] || null;
    return resolveScheduledTemplateEntry(assignedId, customTemplates, readyGymTemplates);
  };

  const summaryAssignedTpl = resolveDayAssignedTemplate(summaryDayMeta.key);
  const assignedExercises = Array.isArray(summaryAssignedTpl?.exercises)
    ? summaryAssignedTpl.exercises
    : [];
  const totalDaySets = assignedExercises.reduce(
    (acc, ex) => acc + Math.max(1, Number(ex?.series) || 4),
    0
  );
  const estimatedDayMins =
    assignedExercises.length > 0 ? Math.max(20, Math.round(totalDaySets * 2.4)) : 0;

  const summaryDist = useMemo(
    () =>
      computeMuscleDistributionPct
        ? computeMuscleDistributionPct(assignedExercises, summaryAssignedTpl?.name || '').slice(0, 3)
        : [],
    [computeMuscleDistributionPct, assignedExercises, summaryAssignedTpl?.name]
  );

  const selectedDayCompletedState = useMemo(() => {
    const dayIso = weekIsoByKey[summaryDayMeta.key] || '';
    const isTodaySelected = summaryDayMeta.key === realTodayKey;
    if (!isTodaySelected) {
      const donePast = Boolean(
        dayIso &&
          (checkedInSet.has(dayIso) || memberCompletedDays?.[dayIso]?.status === 'completed')
      );
      return { isThisRoutineDone: donePast, hasAnotherSessionToday: false };
    }
    if (!summaryAssignedTpl || assignedExercises.length === 0) {
      return {
        isThisRoutineDone: false,
        hasAnotherSessionToday: Boolean(isTodayWorkoutDoneGlobal),
      };
    }
    const dayKeyCandidate = `week-${summaryDayMeta.key}-${summaryAssignedTpl.id}`;
    const sig = buildRoutineSignature
      ? buildRoutineSignature(
          {
            dayKey: dayKeyCandidate,
            templateName: summaryAssignedTpl.name,
            exercises: assignedExercises,
          },
          assignedExercises
        )
      : dayKeyCandidate;
    const isMatchedSig =
      (Array.isArray(completedSignaturesToday) && completedSignaturesToday.includes(sig)) ||
      (Array.isArray(completedSignaturesToday) &&
        completedSignaturesToday.length === 0 &&
        Array.isArray(completedDayKeysToday) &&
        completedDayKeysToday.includes(dayKeyCandidate));
    return {
      isThisRoutineDone: Boolean(isMatchedSig),
      hasAnotherSessionToday: Boolean(!isMatchedSig && isTodayWorkoutDoneGlobal),
    };
  }, [
    weekIsoByKey,
    summaryDayMeta.key,
    realTodayKey,
    checkedInSet,
    memberCompletedDays,
    summaryAssignedTpl,
    assignedExercises,
    isTodayWorkoutDoneGlobal,
    buildRoutineSignature,
    completedSignaturesToday,
    completedDayKeysToday,
  ]);

  const hasExistingWeekSchedule = useMemo(() => {
    const hasCustomWeekEntries = customWeekDays.some((wd) => {
      const val = customWeekSchedule?.[wd.key];
      return Boolean(val && val !== 'rest');
    });
    return Boolean(useCustomWeek && hasCustomWeekEntries);
  }, [customWeekDays, customWeekSchedule, useCustomWeek]);

  const qPlantNorm = normalizeExerciseText(plantillasSearchQuery);

  const matchesFocusFilter = (itemFocus = '', itemText = '') => {
    if (plantillasFocusFilter === 'todos') return true;
    if (itemFocus) {
      if (plantillasFocusFilter === 'tren_superior') {
        return itemFocus === 'tren_superior' || itemFocus === 'estetica';
      }
      return itemFocus === plantillasFocusFilter;
    }
    const hay = normalizeExerciseText(itemText);
    if (plantillasFocusFilter === 'gluteo_pierna') {
      return /glute|femoral|pierna|cuadricep/.test(hay);
    }
    if (plantillasFocusFilter === 'tren_superior') {
      return /pecho|espalda|hombro|torso|empuje|traccion|bicep|tricep|upper|tren superior/.test(
        hay
      );
    }
    if (plantillasFocusFilter === 'full_body') {
      return /full body|express|cuerpo completo/.test(hay);
    }
    if (plantillasFocusFilter === 'hipertrofia') {
      return /hipertrofia|push|pull|torso|empuje|traccion|fuerza/.test(hay);
    }
    return true;
  };

  const filteredWeeklyPlans = useMemo(
    () =>
      WEEKLY_PLANS_CATALOG.filter((plan) => {
        if (
          plantillasDaysFilter !== 'todos' &&
          String(plan.daysPerWeek) !== String(plantillasDaysFilter)
        ) {
          return false;
        }
        if (!matchesFocusFilter(plan.focus, `${plan.title} ${plan.subtitle}`)) {
          return false;
        }
        if (!qPlantNorm) return true;
        const dayNames = customWeekDays.map((wd) => plan.schedule?.[wd.key]?.name || '').join(' ');
        const hay = normalizeExerciseText(
          `${plan.title} ${plan.subtitle} ${plan.focusLabel} ${plan.daysPerWeek} dias ${plan.level} ${dayNames}`
        );
        return hay.includes(qPlantNorm);
      }),
    [plantillasDaysFilter, plantillasFocusFilter, qPlantNorm, customWeekDays]
  );

  const filteredReadyTemplates = useMemo(
    () =>
      (Array.isArray(readyGymTemplates) ? readyGymTemplates : []).filter((tpl) => {
        const exList = Array.isArray(tpl?.exercises) ? tpl.exercises : [];
        const textAll = `${tpl?.name || ''} ${tpl?.subtitle || ''} ${exList
          .map((e) => `${e?.name || e?.ejercicio || ''} ${e?.muscle_group || ''}`)
          .join(' ')}`;
        if (!matchesFocusFilter('', textAll)) return false;
        if (!qPlantNorm) return true;
        return normalizeExerciseText(textAll).includes(qPlantNorm);
      }),
    [readyGymTemplates, plantillasFocusFilter, qPlantNorm]
  );

  const filteredSharedRoutines = useMemo(
    () =>
      (Array.isArray(sharedRoutines) ? sharedRoutines : []).filter((sr) => {
        const exTexts =
          sr.routine_type === 'weekly' && sr.payload?.schedule
            ? customWeekDays
                .map((wd) => {
                  const d = sr.payload.schedule?.[wd.key];
                  return `${d?.name || ''} ${(Array.isArray(d?.exercises) ? d.exercises : [])
                    .map((e) => `${e?.name || ''} ${e?.muscle_group || ''}`)
                    .join(' ')}`;
                })
                .join(' ')
            : (Array.isArray(sr.payload?.exercises) ? sr.payload.exercises : [])
                .map((e) => `${e?.name || ''} ${e?.muscle_group || ''}`)
                .join(' ');
        const textAll = `${sr?.title || ''} ${sr?.description || ''} ${sr?.focus || ''} ${
          sr?.author_name || ''
        } ${exTexts}`;
        if (!matchesFocusFilter('', textAll)) return false;
        if (!qPlantNorm) return true;
        return normalizeExerciseText(textAll).includes(qPlantNorm);
      }),
    [sharedRoutines, plantillasFocusFilter, qPlantNorm, customWeekDays]
  );

  const openProgramViewer = (sourcePlan, sourceKind = 'catalog') => {
    if (!sourcePlan) return;
    const resolvedDays = [];

    if (sourceKind === 'saved_program') {
      const daysArr = Array.isArray(sourcePlan.days) ? sourcePlan.days : [];
      daysArr.forEach((d, idx) => {
        const wKey = normalizeWeekKeySafe(d?.key || `dia-${idx + 1}`, d?.label || '');
        const meta = customWeekDays[idx] || customWeekDays.find((w) => w.key === wKey) || customWeekDays[idx % 7];
        const exList = Array.isArray(d?.exercises) ? d.exercises : [];
        if (exList.length === 0) return;
        const totalSets = exList.reduce((sum, ex) => sum + Math.max(1, Number(ex?.series) || 4), 0);
        resolvedDays.push({
          key: d.key || wKey,
          label: meta?.label || d?.label || `Día ${idx + 1}`,
          shortPill: meta?.pill || `D${idx + 1}`,
          name: d?.name || meta?.label || `Día ${idx + 1}`,
          exercises: exList,
          estMins: Math.max(20, Math.round(totalSets * 2.4)),
        });
      });
    } else if (sourceKind === 'cloud_routine') {
      const daysArr = Array.isArray(sourcePlan.days_config)
        ? sourcePlan.days_config
        : Array.isArray(sourcePlan.days)
        ? sourcePlan.days
        : [];
      daysArr.forEach((d, idx) => {
        const wKey = normalizeWeekKeySafe(d?.dayKey || `dia-${idx + 1}`, d?.label || d?.day || '');
        const meta = customWeekDays.find((w) => w.key === wKey) || customWeekDays[idx % 7];
        const exList = Array.isArray(d?.exercises) ? d.exercises : [];
        if (exList.length === 0) return;
        const totalSets = exList.reduce((sum, ex) => sum + Math.max(1, Number(ex?.series) || 4), 0);
        resolvedDays.push({
          key: wKey,
          label: d?.label || d?.day || meta?.label || `Día ${idx + 1}`,
          shortPill: meta?.pill || `D${idx + 1}`,
          name: d?.focus || d?.name || d?.label || `Día ${idx + 1}`,
          exercises: exList,
          estMins: Math.max(20, Math.round(totalSets * 2.4)),
        });
      });
    } else if (sourceKind === 'shared_weekly') {
      customWeekDays.forEach((wd) => {
        const dayObj = sourcePlan.payload?.schedule?.[wd.key];
        const exRaw = Array.isArray(dayObj?.exercises) ? dayObj.exercises : [];
        if (!dayObj || exRaw.length === 0) return;
        const exResolved = exRaw.map((sp, idx) => ({
          ...sp,
          uid: sp?.uid || `PRV-${sourcePlan.id}-${wd.key}-${idx}`,
          name: sp?.name || sp?.ejercicio || 'Ejercicio',
          ejercicio: sp?.ejercicio || sp?.name || 'Ejercicio',
          series: Math.max(1, Number(sp?.series) || 4),
          reps: String(sp?.reps || '10–12'),
        }));
        const totalSets = exResolved.reduce(
          (sum, ex) => sum + Math.max(1, Number(ex?.series) || 4),
          0
        );
        resolvedDays.push({
          key: wd.key,
          label: wd.label,
          shortPill: wd.pill,
          name: dayObj.name || wd.label,
          exercises: exResolved,
          estMins: Math.max(20, Math.round(totalSets * 2.4)),
        });
      });
    } else {
      customWeekDays.forEach((wd) => {
        const dayObj = sourcePlan.schedule?.[wd.key];
        const exRaw = Array.isArray(dayObj?.exercises) ? dayObj.exercises : [];
        if (!dayObj || exRaw.length === 0) return;
        const exResolved = exRaw.map((sp, idx) => {
          const r = resolveExerciseWithAliases
            ? resolveExerciseWithAliases(sp, catalogForPlans, null, `${sourcePlan.id}-${wd.key}`, idx)
            : { ...sp, name: sp?.name || 'Ejercicio' };
          return {
            ...r,
            name: r.name || sp?.name || 'Ejercicio',
            ejercicio: r.name || sp?.name || 'Ejercicio',
            series: Math.max(1, Number(r.series ?? sp?.series) || 4),
            reps: String(r.reps || sp?.reps || '10–12'),
          };
        });
        const totalSets = exResolved.reduce(
          (sum, ex) => sum + Math.max(1, Number(ex?.series) || 4),
          0
        );
        resolvedDays.push({
          key: wd.key,
          label: wd.label,
          shortPill: wd.pill,
          name: dayObj.name || wd.label,
          exercises: exResolved,
          estMins: Math.max(20, Math.round(totalSets * 2.4)),
        });
      });
    }

    if (resolvedDays.length === 0) return;
    setExpandedDayIdx(0);
    setLastViewedProgramDayIndex(0);
    setConfirmFullReplace(false);
    setImportSheetOpen(false);
    setImportSourceDayIdx(0);
    setImportTargetWeekKey('');
    setProgramPreview({
      id: sourcePlan.id || `plan-${Date.now()}`,
      sourceKind,
      rawPlan: sourcePlan,
      title: String(sourcePlan.title || 'Programa semanal').trim(),
      subtitle: String(
        sourcePlan.subtitle || sourcePlan.description || sourcePlan.goal || ''
      ).trim(),
      focusLabel: String(
        sourcePlan.focusLabel || sourcePlan.focus || sourcePlan.methodology || 'Entrenamiento'
      ).trim(),
      sourceAuthor:
        sourceKind === 'shared_weekly'
          ? String(sourcePlan.author_name || 'Comunidad')
          : tenantBrandName,
      days: resolvedDays,
    });
  };

  const handleTriggerApplyFullProgram = async () => {
    if (!programPreview || isApplyingProgram) return;
    if (hasExistingWeekSchedule && !confirmFullReplace) {
      setConfirmFullReplace(true);
      return;
    }
    setIsApplyingProgram(true);
    try {
      const { sourceKind, rawPlan, title, days } = programPreview;
      if (sourceKind === 'saved_program') {
        await onApplySavedWeeklyProgram?.(rawPlan);
      } else if (sourceKind === 'catalog') {
        await onApplyWeeklyPlan?.(rawPlan);
      } else if (sourceKind === 'shared_weekly') {
        await onApplySharedWeekly?.(rawPlan);
      } else {
        await onApplyCloudWeekly?.({ id: programPreview.id, title, days });
      }
      setConfirmFullReplace(false);
      setProgramPreview(null);
      setHubActionToast({
        message: `✓ "${title}" aplicado a Mi Semana`,
        actionLabel: 'Ver en Mi Semana',
        targetDayKey: 'lun',
      });
    } finally {
      setIsApplyingProgram(false);
    }
  };

  const handleOpenImportSingleDaySheet = () => {
    if (!programPreview?.days?.length) return;
    const safeIdx = Math.max(
      0,
      Math.min(lastViewedProgramDayIndex, programPreview.days.length - 1)
    );
    setConfirmFullReplace(false);
    setImportSourceDayIdx(safeIdx);
    setImportTargetWeekKey('');
    setImportSheetOpen(true);
  };

  const handleConfirmImportSingleDay = async () => {
    if (!programPreview || !importTargetWeekKey || isApplyingProgram) return;
    const srcDay = programPreview.days?.[importSourceDayIdx] || programPreview.days?.[0];
    if (!srcDay) return;
    setIsApplyingProgram(true);
    try {
      const res = await onImportSingleDayToWeek?.({
        dayObj: srcDay,
        targetWeekKey: importTargetWeekKey,
        programTitle: programPreview.title,
      });
      if (res?.ok !== false) {
        const targetMeta =
          customWeekDays.find((d) => d.key === importTargetWeekKey) || { label: 'Día seleccionado' };
        setImportSheetOpen(false);
        setProgramPreview(null);
        setHubActionToast({
          message: `✓ "${srcDay.name || srcDay.label}" aplicado a ${targetMeta.label}`,
          actionLabel: 'Ir a Mi Semana',
          targetDayKey: importTargetWeekKey,
        });
      }
    } finally {
      setIsApplyingProgram(false);
    }
  };

  const handleDuplicateTemplate = async (tpl) => {
    if (!tpl || !onSaveCustomTemplates || isSavingTemplate) return;
    const exList = Array.isArray(tpl.exercises) ? tpl.exercises : [];
    const copyName = `${String(tpl.name || 'Mi Rutina').trim()} (Copia)`;
    const cloned = {
      id: `tpl-${Date.now()}-dup`,
      name: copyName,
      notes: tpl.notes || '',
      includeWarmupStretch: tpl.includeWarmupStretch !== false,
      updatedAt: new Date().toISOString(),
      exercises: exList.map((ex, idx) => ({
        ...ex,
        uid: `TPL-DUP-${Date.now()}-${idx}`,
      })),
    };
    const res = await onSaveCustomTemplates([cloned, ...customTemplates]);
    if (res?.ok !== false) {
      setHubActionToast({
        message: `✓ "${copyName}" duplicada en Mis Rutinas`,
        actionLabel: '',
        targetDayKey: '',
      });
    }
  };

  const renderImportModals = () => {
    if (!programPreview) return null;

    const programDays = programPreview.days || [];
    const selectedTargetMeta = customWeekDays.find((d) => d.key === importTargetWeekKey) || null;
    const canConfirmImport = Boolean(importTargetWeekKey && !isApplyingProgram);

    const modalsContent = (
      <>
        {/* Visor de Programa (Full-height dark sheet) */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label={programPreview.title}
          onClick={() => !isApplyingProgram && !importSheetOpen && setProgramPreview(null)}
          className="fixed inset-0 z-[125] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-bh-pop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-[90dvh] sm:h-auto sm:max-h-[88dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/[0.08] bg-[#09090B] text-white shadow-2xl"
          >
            {/* Header fijo */}
            <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0E0E12] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-white/[0.1] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular">
                    {programDays.length} {programDays.length === 1 ? 'día/sem' : 'días/sem'}
                  </span>
                  {programPreview.focusLabel && (
                    <span className="rounded-full border border-[#EF4444]/35 bg-[#DC2626]/15 px-2.5 py-0.5 text-[10px] font-bold text-red-200">
                      {programPreview.focusLabel}
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-black text-white leading-snug break-words">
                  {programPreview.title}
                </h3>
              </div>
              <button
                type="button"
                disabled={isApplyingProgram}
                onClick={() => setProgramPreview(null)}
                aria-label="Cerrar programa"
                className="h-9 w-9 rounded-full border border-white/[0.1] bg-[#18181D] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Cuerpo scrolleable */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-6 space-y-2.5">
              {programPreview.subtitle && (
                <p className="text-xs text-zinc-400 leading-relaxed px-0.5 pb-1">
                  {programPreview.subtitle}
                </p>
              )}

              {programDays.map((d, dIdx) => {
                const isOpen = expandedDayIdx === dIdx;
                return (
                  <div
                    key={`prog-day-${d.key}-${dIdx}`}
                    className={`rounded-2xl border transition overflow-hidden ${
                      isOpen
                        ? 'border-white/20 bg-[#18181D]'
                        : 'border-white/[0.08] bg-[#121216]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setLastViewedProgramDayIndex(dIdx);
                        setExpandedDayIdx(isOpen ? -1 : dIdx);
                      }}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex items-start gap-3 flex-1">
                        <span
                          className={`mt-0.5 h-7 px-2.5 rounded-lg font-mono text-[11px] font-black inline-flex items-center justify-center shrink-0 ${
                            isOpen
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-white/[0.08] text-zinc-200'
                          }`}
                        >
                          Día {dIdx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-black text-white leading-snug break-words">
                            {d.name || d.label}
                          </div>
                          <div className="text-[11px] font-semibold text-zinc-400 bh-tabular">
                            {d.label} · {d.exercises.length}{' '}
                            {d.exercises.length === 1 ? 'ejercicio' : 'ejercicios'} · ~{d.estMins}{' '}
                            min
                          </div>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-white' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden border-t border-white/[0.08] bg-[#0B0B0F] divide-y divide-white/[0.06]"
                      >
                        {d.exercises.map((ex, eIdx) => (
                          <div
                            key={`prog-ex-${d.key}-${eIdx}`}
                            className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                          >
                            <span className="font-semibold text-zinc-100 leading-snug break-words flex-1">
                              <span className="text-zinc-500 font-mono mr-1.5">{eIdx + 1}.</span>
                              {ex.name || ex.ejercicio}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-zinc-300 shrink-0 pt-0.5 bh-tabular">
                              {ex.series || 4}×{ex.reps || '10-12'}
                            </span>
                          </div>
                        ))}
                      </motion.div>
                    )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {/* Footer fijo */}
            <div className="shrink-0 border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2.5">
              {confirmFullReplace && (
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs space-y-2 animate-bh-pop">
                  <div className="font-bold text-amber-200 leading-snug">
                    ¿Reemplazar tu semana actual por este programa de {programDays.length} días?
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isApplyingProgram}
                      onClick={() => setConfirmFullReplace(false)}
                      className="rounded-xl border border-white/15 bg-white/[0.06] py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isApplyingProgram}
                      onClick={handleTriggerApplyFullProgram}
                      className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                    >
                      {isApplyingProgram ? 'Aplicando...' : 'Sí, reemplazar semana'}
                    </button>
                  </div>
                </div>
              )}

              {!confirmFullReplace && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isApplyingProgram}
                    onClick={handleOpenImportSingleDaySheet}
                    className="rounded-2xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.12] py-3 px-3 text-xs font-bold text-white transition cursor-pointer"
                  >
                    Importar 1 día
                  </button>
                  <button
                    type="button"
                    disabled={isApplyingProgram}
                    onClick={handleTriggerApplyFullProgram}
                    className="rounded-2xl bg-[#DC2626] hover:bg-[#EF4444] py-3 px-3 text-xs font-black text-white shadow-[0_6px_20px_rgba(220,38,38,0.32)] transition cursor-pointer disabled:opacity-50"
                  >
                    {isApplyingProgram ? 'Aplicando...' : 'Usar programa completo'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sheet dedicado "Importar 1 día" ENCIMA del visor */}
        {importSheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Importar 1 día a tu semana"
            onClick={() => !isApplyingProgram && setImportSheetOpen(false)}
            className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-bh-pop"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[86dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#09090B] text-white shadow-2xl"
            >
              {/* Header fijo */}
              <div className="px-5 py-4 border-b border-white/[0.08] bg-[#0E0E12] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                    {programPreview.title}
                  </div>
                  <h3 className="text-base font-black text-white">Importar 1 día</h3>
                </div>
                <button
                  type="button"
                  disabled={isApplyingProgram}
                  onClick={() => setImportSheetOpen(false)}
                  aria-label="Cerrar importar 1 día"
                  className="h-9 w-9 rounded-full border border-white/[0.1] bg-[#18181D] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Cuerpo scrolleable */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-6 space-y-5">
                {/* Paso 1: Día del programa a copiar */}
                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                    1. Día del programa a copiar
                  </div>
                  <div
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                    className="flex gap-2 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden"
                  >
                    {programDays.map((d, idx) => {
                      const active = importSourceDayIdx === idx;
                      return (
                        <button
                          key={`imp-src-${d.key}-${idx}`}
                          type="button"
                          onClick={() => setImportSourceDayIdx(idx)}
                          className={`shrink-0 w-44 rounded-2xl border p-3 text-left transition cursor-pointer space-y-1 ${
                            active
                              ? 'border-[#EF4444] bg-[#DC2626]/15 ring-1 ring-[#EF4444]/40'
                              : 'border-white/[0.08] bg-[#121216] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                              Día {idx + 1}
                            </span>
                            <span className="text-[10px] font-bold text-zinc-400 bh-tabular">
                              {d.exercises.length} ej.
                            </span>
                          </div>
                          <div className="text-xs font-black text-white leading-snug break-words">
                            {d.name || d.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paso 2: Día de tu semana donde ponerlo */}
                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
                    2. Día de tu semana donde ponerlo
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {customWeekDays.map((wd) => {
                      const existingTpl = resolveDayAssignedTemplate(wd.key);
                      const existingLabel = existingTpl ? existingTpl.name : 'Descanso';
                      const isSel = importTargetWeekKey === wd.key;
                      return (
                        <button
                          key={`imp-tgt-${wd.key}`}
                          type="button"
                          onClick={() => setImportTargetWeekKey(wd.key)}
                          className={`rounded-2xl border px-3 py-2.5 text-left transition cursor-pointer space-y-0.5 ${
                            isSel
                              ? 'border-[#EF4444] bg-[#DC2626] text-white shadow-[0_6px_16px_rgba(220,38,38,0.28)]'
                              : 'border-white/[0.08] bg-[#121216] text-zinc-200 hover:border-white/20 hover:bg-[#18181D]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-black">{wd.label}</span>
                            {wd.key === realTodayKey && (
                              <span
                                className={`rounded-full px-1.5 py-0.2 text-[9px] font-black uppercase ${
                                  isSel
                                    ? 'bg-white/25 text-white'
                                    : 'bg-[#DC2626]/20 text-red-300'
                                }`}
                              >
                                HOY
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] leading-snug line-clamp-1 ${
                              isSel ? 'text-red-100 font-semibold' : 'text-zinc-400'
                            }`}
                          >
                            {wd.pill} · {existingLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Footer fijo con candado estricto */}
              <div className="shrink-0 border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] grid grid-cols-[auto_1fr] gap-2.5">
                <button
                  type="button"
                  disabled={isApplyingProgram}
                  onClick={() => setImportSheetOpen(false)}
                  className="rounded-2xl border border-white/[0.12] bg-[#18181D] px-4 py-3 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!canConfirmImport}
                  onClick={handleConfirmImportSingleDay}
                  className={`rounded-2xl py-3 px-4 text-xs font-black transition ${
                    canConfirmImport
                      ? 'bg-[#DC2626] hover:bg-[#EF4444] text-white cursor-pointer shadow-[0_6px_20px_rgba(220,38,38,0.32)]'
                      : 'bg-zinc-800 text-zinc-400 opacity-40 cursor-not-allowed pointer-events-none'
                  }`}
                >
                  {isApplyingProgram
                    ? 'Guardando...'
                    : selectedTargetMeta
                    ? `Aplicar a ${selectedTargetMeta.label}`
                    : 'Elige un día destino'}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );

    return typeof document !== 'undefined' ? createPortal(modalsContent, document.body) : modalsContent;
  };

  return (
    <div
      key="plantillas"
      className={`space-y-4 ${
        isFloatingWorkoutBarVisible ? 'pb-56' : 'pb-36'
      } animate-[bhFadeUp_0.32s_cubic-bezier(0.16,1,0.3,1)]`}
    >
      {/* Barra superior del Hub: Mi Semana | Mis Rutinas | Explorar */}
      <div className="bh-glass-panel bh-specular-top rounded-2xl p-1.5 grid grid-cols-3 gap-1">
        {[
          { id: 'semana', label: 'Mi Semana' },
          {
            id: 'mis',
            label: 'Mis Rutinas',
            count: savedWeeklyPrograms.length + savedSingleTemplates.length,
          },
          { id: 'explorar', label: 'Explorar' },
        ].map((tabItem) => {
          const isTabActive = activeTab === tabItem.id;
          return (
            <motion.button
              key={tabItem.id}
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setOpenMenuTplId(null);
                setAssignMenuTplId(null);
                onChangePlantillasTab?.(tabItem.id);
              }}
              className={`relative rounded-xl py-2.5 px-2 text-xs transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                isTabActive ? 'text-white font-black' : 'text-zinc-400 hover:text-white font-semibold'
              }`}
            >
              {isTabActive && (
                <motion.span
                  layoutId="bh-templates-subtab-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bh-cta-skin shadow-sm"
                />
              )}
              <span className="relative z-10 truncate">{tabItem.label}</span>
              {typeof tabItem.count === 'number' && (
                <span
                  className={`relative z-10 rounded-full px-1.5 py-0.2 text-[10px] font-bold bh-tabular ${
                    isTabActive ? 'bg-white/20 text-white' : 'bg-white/[0.07] text-zinc-300'
                  }`}
                >
                  {tabItem.count}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>

      {plantillasErrorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs font-bold text-amber-200 text-center animate-bh-pop"
        >
          ⚠️ {plantillasErrorMsg}
        </div>
      )}

      {(hubActionToast || plantillasToastMsg) && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2.5 animate-bh-pop"
        >
          <span className="leading-snug flex-1">
            {hubActionToast?.message || plantillasToastMsg}
          </span>
          {hubActionToast?.actionLabel && (
            <button
              type="button"
              onClick={() => {
                if (hubActionToast.targetDayKey) {
                  onSelectWeekDay?.(hubActionToast.targetDayKey);
                }
                onChangePlantillasTab?.('semana');
                setHubActionToast(null);
                onSetToastMsg?.('');
              }}
              className="shrink-0 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 px-3 py-1.5 text-[11px] font-black cursor-pointer transition"
            >
              {hubActionToast.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* ==================== 1. SUB-VISTA: MI SEMANA ==================== */}
      <AnimatePresence mode="wait">
      {activeTab === 'semana' && (
        <motion.div
          key="hub-tab-semana"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-4"
        >
          <section className="bh-glass-panel bh-specular-top rounded-[26px] p-4 sm:p-5 space-y-4">
            {/* Header compacto */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Calendar className="h-4 w-4 text-[#EF4444] shrink-0" />
                  <h2 className="text-sm sm:text-base font-black text-white tracking-tight truncate">
                    Mi Semana
                  </h2>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={useCustomWeek}
                  onClick={onToggleUseCustomWeek}
                  className={`shrink-0 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                    useCustomWeek
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/[0.1] bg-[#18181D] text-zinc-300 hover:text-white'
                  }`}
                >
                  <span>Usar en Entrenar</span>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      useCustomWeek ? 'bg-emerald-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                        useCustomWeek ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {customWeekDays.some((wd) => {
                const t = resolveDayAssignedTemplate(wd.key);
                return Boolean(t && Array.isArray(t.exercises) && t.exercises.length > 0);
              }) && (
                <button
                  type="button"
                  onClick={onShareWeeklySchedule}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#18181D] hover:bg-white/[0.09] px-3 py-2 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Share2 className="h-3.5 w-3.5 text-[#EF4444] shrink-0" />
                  <span>Publicar en Comunidad</span>
                </button>
              )}
            </div>

            {/* Tira superior interactiva de 7 días (L M M J V S D) */}
            <div className="grid grid-cols-7 gap-1.5">
              {customWeekDays.map((wd) => {
                const dayTpl = resolveDayAssignedTemplate(wd.key);
                const isSelected = summaryDayMeta.key === wd.key;
                const isToday = wd.key === realTodayKey;
                const dayIso = weekIsoByKey[wd.key] || '';
                const isCompletedDay = Boolean(
                  dayIso &&
                    dayIso <= todayISO &&
                    (checkedInSet.has(dayIso) ||
                      memberCompletedDays?.[dayIso]?.status === 'completed' ||
                      (isToday &&
                        (completedDayKeysToday.length > 0 || completedSignaturesToday.length > 0)))
                );

                return (
                  <button
                    key={`strip-${wd.key}`}
                    type="button"
                    onClick={() => onSelectWeekDay?.(wd.key)}
                    className={`rounded-2xl border py-2 px-1 flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                      isSelected
                        ? isToday
                          ? 'border-[#EF4444] bg-[#DC2626] text-white shadow-[0_6px_16px_rgba(220,38,38,0.32)]'
                          : 'border-white bg-white text-zinc-950 font-black'
                        : isToday
                        ? 'border-[#EF4444]/60 bg-[#DC2626]/15 text-white'
                        : dayTpl
                        ? 'border-white/[0.08] bg-[#18181D] text-zinc-200 hover:border-white/25'
                        : 'border-white/[0.05] bg-[#0E0E12] text-zinc-500 hover:border-white/15'
                    }`}
                  >
                    <span className="text-[9px] font-black uppercase leading-none h-2.5">
                      {isToday ? 'HOY' : ''}
                    </span>
                    <span className="text-xs font-black leading-none">
                      {DAY_SHORT_CODE[wd.key] || wd.pill?.[0]}
                    </span>
                    <div className="h-3.5 flex items-center justify-center">
                      {isCompletedDay ? (
                        <Check
                          className={`h-3 w-3 stroke-[3] ${
                            isSelected && !isToday ? 'text-emerald-600' : 'text-emerald-400'
                          }`}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            dayTpl
                              ? isSelected && !isToday
                                ? 'bg-[#DC2626]'
                                : isToday && isSelected
                                ? 'bg-white'
                                : 'bg-[#EF4444]'
                              : isSelected && !isToday
                              ? 'bg-zinc-400'
                              : 'bg-zinc-700'
                          }`}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tarjeta protagonista del día seleccionado */}
            <AnimatePresence mode="wait">
            <motion.div
              key={`hero-${summaryDayMeta.key}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase tracking-[0.14em] text-zinc-400">
                      {summaryDayMeta.label}
                    </span>
                    {summaryDayMeta.key === realTodayKey && (
                      <span className="rounded-full bg-[#DC2626]/20 border border-[#EF4444]/40 px-2 py-0.2 text-[9px] font-black uppercase text-red-300">
                        HOY
                      </span>
                    )}
                    {summaryDist[0]?.muscle && summaryAssignedTpl && (
                      <span className="rounded-full border border-white/[0.08] bg-white/[0.05] px-2 py-0.2 text-[10px] font-bold text-zinc-300">
                        {summaryDist.map((d) => d.muscle).slice(0, 2).join(' · ')}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base sm:text-lg font-black text-white leading-snug break-words">
                    {summaryAssignedTpl ? summaryAssignedTpl.name : 'Descanso y recuperación'}
                  </h3>

                  {summaryAssignedTpl && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-zinc-400 bh-tabular">
                      <span>
                        {assignedExercises.length}{' '}
                        {assignedExercises.length === 1 ? 'ejercicio' : 'ejercicios'}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> ~{estimatedDayMins} min
                      </span>
                    </div>
                  )}
                </div>

                {summaryAssignedTpl && (
                  <button
                    type="button"
                    onClick={() => onOpenDayEditor?.(summaryDayMeta, summaryAssignedTpl)}
                    title={`Editar ejercicios de ${summaryDayMeta.label}`}
                    aria-label={`Editar ${summaryDayMeta.label}`}
                    className="h-8 w-8 rounded-full border border-white/[0.1] bg-[#121216] hover:bg-white/[0.1] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {selectedDayCompletedState.isThisRoutineDone && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-bold text-emerald-200 inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>Entreno completado hoy</span>
                </div>
              )}

              {selectedDayCompletedState.hasAnotherSessionToday && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-bold text-emerald-200 inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>Ya registraste 1 sesión hoy</span>
                </div>
              )}

              {summaryAssignedTpl && assignedExercises.length > 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0F]/80 divide-y divide-white/[0.06]">
                  {assignedExercises.map((ex, idx) => (
                    <motion.div
                      key={ex.uid || `${summaryDayMeta.key}-ex-${idx}`}
                      initial={{ opacity: 0, y: 12 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(idx, 6) * 0.035,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <span className="font-semibold text-zinc-100 leading-snug break-words flex-1">
                        <span className="font-mono text-zinc-500 mr-1.5">{idx + 1}.</span>
                        {ex.name || ex.ejercicio}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-zinc-300 shrink-0 pt-0.5 bh-tabular">
                        {ex.series || 4}×{ex.reps || '10-12'}
                      </span>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#121216] px-4 py-4 text-center text-xs text-zinc-400 leading-relaxed">
                  Sin rutina asignada para {summaryDayMeta.label}. Toca{' '}
                  <strong className="text-white">Cambiar día</strong> para elegir una rutina o
                  explora programas semanales.
                </div>
              )}

              {/* 2 botones bien proporcionados lado a lado */}
              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                {summaryAssignedTpl && assignedExercises.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onTrainAssignedDay?.(summaryDayMeta, summaryAssignedTpl)}
                    className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(220,38,38,0.28)] transition cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                    <span>Entrenar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenDayEditor?.(summaryDayMeta, null)}
                    className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    <span>Armar rutina</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenWeekPicker}
                  className="rounded-xl border border-white/[0.12] bg-[#121216] hover:bg-white/[0.1] py-2.5 px-3 text-xs font-bold text-white transition cursor-pointer"
                >
                  Cambiar día
                </button>
              </div>
            </motion.div>
            </AnimatePresence>
          </section>

          {/* Panorama semanal compacto debajo (Lun..Dom) */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="bh-glass-panel bh-specular-top rounded-[24px] p-3.5 space-y-2"
          >
            <div className="px-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
              Panorama semanal
            </div>
            <div className="divide-y divide-white/[0.06]">
              {customWeekDays.map((wd) => {
                const dayTpl = resolveDayAssignedTemplate(wd.key);
                const isSelected = summaryDayMeta.key === wd.key;
                const isToday = wd.key === realTodayKey;
                const dayCount = Array.isArray(dayTpl?.exercises) ? dayTpl.exercises.length : 0;
                return (
                  <button
                    key={`overview-${wd.key}`}
                    type="button"
                    onClick={() => onSelectWeekDay?.(wd.key)}
                    className={`w-full px-2.5 py-2.5 flex items-center justify-between gap-3 text-left transition cursor-pointer rounded-xl ${
                      isSelected ? 'bg-[#18181D]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-9 text-[11px] font-black shrink-0 ${
                          isToday
                            ? 'text-[#EF4444]'
                            : isSelected
                            ? 'text-white'
                            : 'text-zinc-400'
                        }`}
                      >
                        {wd.pill}
                      </span>
                      <span
                        className={`text-xs font-bold leading-snug break-words flex-1 ${
                          dayTpl ? 'text-white' : 'text-zinc-500'
                        }`}
                      >
                        {dayTpl ? dayTpl.name : 'Descanso'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {dayCount > 0 && (
                        <span className="text-[10px] font-semibold text-zinc-400 bh-tabular">
                          {dayCount} ej.
                        </span>
                      )}
                      <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.section>
        </motion.div>
      )}

      {/* ==================== 2. SUB-VISTA: MIS RUTINAS ==================== */}
      {activeTab === 'mis' && (
        <motion.div
          key="hub-tab-mis"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-4"
        >
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h2 className="text-base font-black text-white tracking-tight">Mis Rutinas</h2>
              <p className="text-[11px] text-zinc-400">
                Programas semanales guardados y sesiones individuales listas para usar.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCreateTemplate}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-2xl bg-white text-zinc-950 hover:bg-zinc-200 px-3.5 py-2 text-xs font-black cursor-pointer shadow-sm transition"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.75]" />
              <span>Nueva</span>
            </button>
          </div>

          {savedWeeklyPrograms.length === 0 && savedSingleTemplates.length === 0 ? (
            <div className="bh-glass-panel bh-specular-top rounded-[24px] p-6 text-center space-y-3">
              <div className="h-10 w-10 rounded-2xl border border-white/[0.08] bg-[#18181D] mx-auto flex items-center justify-center text-zinc-300">
                <Layers className="h-4 w-4" />
              </div>
              <div className="text-sm font-black text-white">Aún no tienes rutinas propias</div>
              <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                Crea una con <strong className="text-white">+ Nueva</strong> o guarda programas completos desde{' '}
                <strong className="text-white">Explorar</strong>.
              </p>
              <button
                type="button"
                onClick={() => onChangePlantillasTab?.('explorar')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-[#EF4444] px-4 py-2 text-xs font-black text-white cursor-pointer transition"
              >
                <span>Explorar programas →</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {savedWeeklyPrograms.length > 0 && (
                <div className="space-y-3">
                  <div className="px-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                      Programas Semanales ({savedWeeklyPrograms.length})
                    </span>
                  </div>
                  {savedWeeklyPrograms.map((prog, progIdx) => {
                    const progDays = Array.isArray(prog?.days) ? prog.days : [];
                    const totalExercises = progDays.reduce(
                      (acc, d) => acc + (Array.isArray(d?.exercises) ? d.exercises.length : 0),
                      0
                    );
                    const combinedExs = progDays.flatMap((d) =>
                      Array.isArray(d?.exercises) ? d.exercises : []
                    );
                    const progDist = computeMuscleDistributionPct
                      ? computeMuscleDistributionPct(combinedExs, prog.name || '').slice(0, 3)
                      : [];
                    const isProgActive = customWeekDays.some((wd) => {
                      const assignedVal = String(customWeekSchedule?.[wd.key] || '');
                      return (
                        assignedVal.startsWith(`${prog.id}::`) ||
                        (Array.isArray(prog.legacyItemIds) && prog.legacyItemIds.includes(assignedVal))
                      );
                    });

                    return (
                      <motion.div
                        key={prog.id}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{
                          duration: 0.26,
                          delay: Math.min(progIdx, 5) * 0.045,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`bh-glass-panel bh-specular-top rounded-[24px] p-4 space-y-3 transition ${
                          isProgActive ? '!border-emerald-500/45' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-[#EF4444]/35 bg-[#DC2626]/15 px-2.5 py-0.5 text-[10px] font-black text-red-200 bh-tabular">
                                {progDays.length} {progDays.length === 1 ? 'día' : 'días'}/sem
                              </span>
                              {prog.focusLabel && (
                                <span className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                                  {prog.focusLabel}
                                </span>
                              )}
                              {isProgActive && (
                                <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                                  ✓ En Mi Semana
                                </span>
                              )}
                            </div>

                            <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug break-words">
                              {prog.name || 'Programa Semanal'}
                            </h3>

                            <div className="text-xs font-medium text-zinc-400 bh-tabular">
                              {progDays.length} sesiones · {totalExercises} ejercicios totales
                            </div>

                            {progDist.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {progDist.map((d) => (
                                  <span
                                    key={`${prog.id}-m-${d.muscle}`}
                                    className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular"
                                  >
                                    {d.muscle} {d.pct}%
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="relative shrink-0">
                            <button
                              type="button"
                              aria-label="Opciones del programa"
                              onClick={() =>
                                setOpenMenuTplId((prev) => (prev === prog.id ? null : prog.id))
                              }
                              className="h-8 w-8 rounded-full border border-white/[0.1] bg-[#18181D] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>

                            {openMenuTplId === prog.id && (
                              <div className="absolute right-0 top-9 w-48 rounded-2xl border border-white/[0.12] bg-[#18181D] shadow-2xl py-1 z-20 animate-bh-pop">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    onShareSavedProgram?.(prog);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                >
                                  <Share2 className="h-3.5 w-3.5 text-[#EF4444]" />
                                  <span>Publicar en Comunidad</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    openProgramViewer(prog, 'saved_program');
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5 text-zinc-400" />
                                  <span>Ver días</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingTemplate}
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    onDeleteCustomTemplate?.(prog.id, prog.legacyItemIds);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-300 hover:bg-red-500/15 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-red-400" />
                                  <span>Eliminar</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {progDays.map((d, dIdx) => (
                            <span
                              key={`${prog.id}-d-${dIdx}`}
                              className="rounded-lg border border-white/[0.07] bg-[#18181D] px-2 py-1 text-[10px] font-semibold text-zinc-300 leading-snug"
                            >
                              <strong className="text-white font-mono mr-1">D{dIdx + 1}</strong>
                              {d.name || d.label}
                            </span>
                          ))}
                        </div>

                        <div className="space-y-2 pt-0.5">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isSavingTemplate}
                              onClick={async () => {
                                const res = await onApplySavedWeeklyProgram?.(prog);
                                if (res?.ok !== false) {
                                  setHubActionToast({
                                    message: `✓ "${prog.name}" aplicado de Lun a ${
                                      customWeekDays[Math.max(0, Math.min(progDays.length - 1, 6))]?.pill || 'Vie'
                                    }`,
                                    actionLabel: 'Ver en Mi Semana',
                                    targetDayKey: 'lun',
                                  });
                                }
                              }}
                              className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 shadow-[0_6px_16px_rgba(220,38,38,0.25)] transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2.75] shrink-0" />
                              <span>Aplicar toda la semana</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openProgramViewer(prog, 'saved_program')}
                              className="rounded-xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.1] py-2.5 px-3 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span>Ver días</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onShareSavedProgram?.(prog)}
                            className="w-full rounded-xl border border-white/[0.09] bg-[#18181D] hover:bg-white/[0.09] py-2 px-3 text-xs font-bold text-zinc-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <Share2 className="h-3.5 w-3.5 text-[#EF4444] shrink-0" />
                            <span>Publicar en Comunidad</span>
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}

              {savedSingleTemplates.length > 0 && (
                <div className="space-y-3">
                  <div className="px-1">
                    <span className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                      Sesiones Individuales ({savedSingleTemplates.length})
                    </span>
                  </div>
                  {savedSingleTemplates.map((tpl, tplIdx) => {
                    const exList = Array.isArray(tpl?.exercises) ? tpl.exercises : [];
                    const totalSets = exList.reduce(
                      (s, item) => s + Math.max(1, Number(item?.series ?? 4) || 4),
                      0
                    );
                    const estMins =
                      exList.length > 0 ? Math.max(20, Math.round(totalSets * 2.5)) : 20;
                    const dist = computeMuscleDistributionPct
                      ? computeMuscleDistributionPct(exList, tpl?.name || '').slice(0, 3)
                      : [];
                    const tplTarget = {
                      source: 'template',
                      key: `tpl:${tpl.id}`,
                      templateId: tpl.id,
                      dayKey: `tpl-${tpl.id}`,
                      title: tpl.name || 'Mi Rutina',
                      exercises: exList,
                    };
                    const isMenuOpen = openMenuTplId === tpl.id;
                    const isAssignOpen = assignMenuTplId === tpl.id;

                    return (
                      <motion.div
                        key={tpl.id}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{
                          duration: 0.26,
                          delay: Math.min(tplIdx, 5) * 0.045,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="bh-glass-panel bh-specular-top relative rounded-[24px] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug break-words">
                              {tpl.name || 'Mi Rutina'}
                            </h3>
                            <div className="text-xs font-medium text-zinc-400 bh-tabular">
                              {exList.length}{' '}
                              {exList.length === 1 ? 'ejercicio' : 'ejercicios'} · ~{estMins} min
                            </div>
                            {dist.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {dist.map((d) => (
                                  <span
                                    key={`${tpl.id}-chip-${d.muscle}`}
                                    className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular"
                                  >
                                    {d.muscle} {d.pct}%
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {exList.length > 0 && onPreviewTemplate && (
                              <button
                                type="button"
                                aria-label={`Ver ejercicios y animaciones de ${tpl.name || 'rutina'}`}
                                title="Ver ejercicios y animaciones"
                                onClick={() => onPreviewTemplate(tplTarget)}
                                className="h-8 w-8 rounded-full border border-white/[0.1] bg-[#18181D] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                aria-label="Más opciones de rutina"
                                onClick={() =>
                                  setOpenMenuTplId((prev) => (prev === tpl.id ? null : tpl.id))
                                }
                                className="h-8 w-8 rounded-full border border-white/[0.1] bg-[#18181D] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>

                              {isMenuOpen && (
                              <div className="absolute right-0 top-9 w-44 rounded-2xl border border-white/[0.12] bg-[#18181D] shadow-2xl py-1 z-20 animate-bh-pop">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    onOpenEditTemplate?.(tpl);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5 text-zinc-400" />
                                  <span>Editar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    handleDuplicateTemplate(tpl);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                >
                                  <Copy className="h-3.5 w-3.5 text-zinc-400" />
                                  <span>Duplicar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    onShareCustomTemplate?.(tpl);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-100 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                                >
                                  <Share2 className="h-3.5 w-3.5 text-[#EF4444]" />
                                  <span>Compartir</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuTplId(null);
                                    onDeleteCustomTemplate?.(tpl.id);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-300 hover:bg-red-500/15 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-red-400" />
                                  <span>Eliminar</span>
                                </button>
                              </div>
                            )}
                            </div>
                          </div>
                        </div>

                        {dist.length > 0 && (
                          <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06] gap-[1px]">
                            {dist.map((d, dIdx) => (
                              <motion.div
                                key={`${tpl.id}-bar-${d.muscle}`}
                                initial={{ width: 0 }}
                                whileInView={{ width: `${d.pct}%` }}
                                viewport={{ once: true, amount: 0.2 }}
                                transition={{
                                  type: 'spring',
                                  stiffness: 260,
                                  damping: 28,
                                  delay: dIdx * 0.05,
                                }}
                                className={`h-full rounded-full bg-gradient-to-r ${
                                  BAR_GRADIENTS[dIdx % BAR_GRADIENTS.length]
                                }`}
                              />
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => onUseTemplateToday?.(tplTarget)}
                            className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 shadow-[0_6px_16px_rgba(220,38,38,0.25)] transition cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                            <span>Entrenar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuTplId(null);
                              setAssignMenuTplId((prev) => (prev === tpl.id ? null : tpl.id));
                            }}
                            className={`rounded-xl border py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              isAssignOpen
                                ? 'border-white/30 bg-white text-zinc-950 font-black'
                                : 'border-white/[0.12] bg-[#18181D] text-zinc-100 hover:bg-white/[0.1]'
                            }`}
                          >
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            <span>Poner en un día</span>
                          </button>
                        </div>

                        <AnimatePresence initial={false}>
                        {isAssignOpen && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0B0F] p-3 space-y-2"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                              Elige en qué día de Mi Semana poner esta rutina:
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {customWeekDays.map((wd) => {
                                const currentDayTpl = resolveDayAssignedTemplate(wd.key);
                                const currentLabel = currentDayTpl ? currentDayTpl.name : 'Descanso';
                                const isSameTpl =
                                  String(customWeekSchedule?.[wd.key] || '') === String(tpl.id);
                                return (
                                  <button
                                    key={`assign-${tpl.id}-${wd.key}`}
                                    type="button"
                                    onClick={async () => {
                                      setAssignMenuTplId(null);
                                      const res = await onAssignTemplateToDay?.(tpl, wd);
                                      if (res?.ok !== false) {
                                        setHubActionToast({
                                          message: `✓ ${wd.label} actualizado y sincronizado`,
                                          actionLabel: 'Ver en Mi Semana',
                                          targetDayKey: wd.key,
                                        });
                                      }
                                    }}
                                    className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer space-y-0.5 ${
                                      isSameTpl
                                        ? 'border-[#EF4444] bg-[#DC2626]/20 text-white'
                                        : 'border-white/[0.08] bg-[#18181D] text-zinc-200 hover:border-white/25'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 text-[11px] font-black">
                                      <span>{wd.pill}</span>
                                      {isSameTpl && <Check className="h-3 w-3 text-[#EF4444]" />}
                                    </div>
                                    <div className="text-[10px] text-zinc-400 line-clamp-1">
                                      {currentLabel}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}

      {/* ==================== 3. SUB-VISTA: EXPLORAR ==================== */}
      {activeTab === 'explorar' && (
        <motion.div
          key="hub-tab-explorar"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="space-y-3.5"
        >
          <div className="bh-glass-panel bh-specular-top rounded-2xl p-1 grid grid-cols-2 gap-1">
            {[
              { id: 'planes', label: 'Programas' },
              { id: 'comunidad', label: 'Comunidad' },
            ].map((sub) => {
              const activeSub = explorarCatalogMode === sub.id;
              return (
                <button
                  key={`exp-${sub.id}`}
                  type="button"
                  onClick={() => {
                    onChangeExplorarMode?.(sub.id);
                    if (sub.id === 'comunidad') {
                      onLoadSharedRoutines?.();
                    }
                  }}
                  className={`rounded-xl py-2 px-3 text-xs transition cursor-pointer ${
                    activeSub
                      ? 'bg-[#DC2626] text-white font-black shadow-sm'
                      : 'text-zinc-400 hover:text-white font-semibold'
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>

          {/* Buscador + Filtros */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={plantillasSearchQuery}
                onChange={(e) => onChangeSearchQuery?.(e.target.value)}
                placeholder="Buscar programa, músculo o ejercicio..."
                className="w-full rounded-2xl border border-white/[0.08] bg-[#121216] pl-10 pr-8 py-2.5 text-xs font-medium text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
              />
              {plantillasSearchQuery && (
                <button
                  type="button"
                  onClick={() => onChangeSearchQuery?.('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {explorarCatalogMode === 'planes' && (() => {
              const focusMatchedPlans = WEEKLY_PLANS_CATALOG.filter((plan) => {
                if (!matchesFocusFilter(plan.focus, `${plan.title} ${plan.subtitle}`)) return false;
                if (!qPlantNorm) return true;
                const dayNames = customWeekDays.map((wd) => plan.schedule?.[wd.key]?.name || '').join(' ');
                const hay = normalizeExerciseText(
                  `${plan.title} ${plan.subtitle} ${plan.focusLabel} ${plan.daysPerWeek} dias ${plan.level} ${dayNames}`
                );
                return hay.includes(qPlantNorm);
              });
              const dayCountMap = new Map();
              focusMatchedPlans.forEach((p) => {
                const k = String(p.daysPerWeek);
                dayCountMap.set(k, (dayCountMap.get(k) || 0) + 1);
              });
              return (
                <div
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
                >
                  {[
                    { id: 'todos', label: 'Todos', count: focusMatchedPlans.length },
                    { id: '3', label: '3 días', count: dayCountMap.get('3') || 0 },
                    { id: '4', label: '4 días', count: dayCountMap.get('4') || 0 },
                    { id: '5', label: '5 días', count: dayCountMap.get('5') || 0 },
                    { id: '6', label: '6 días', count: dayCountMap.get('6') || 0 },
                  ].map((chip) => {
                    const activeChip = plantillasDaysFilter === chip.id;
                    return (
                      <button
                        key={`df-${chip.id}`}
                        type="button"
                        onClick={() => onChangeDaysFilter?.(chip.id)}
                        className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer bh-tabular ${
                          activeChip
                            ? 'border-white bg-white text-zinc-950 font-black'
                            : chip.count === 0
                            ? 'border-white/[0.06] bg-[#121216] text-zinc-500 hover:text-zinc-300'
                            : 'border-white/[0.08] bg-[#121216] text-zinc-300 hover:bg-[#18181D]'
                        }`}
                      >
                        {chip.label} ({chip.count})
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            <div
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
            >
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'gluteo_pierna', label: 'Mujer / Glúteo' },
                { id: 'tren_superior', label: 'Tren Superior' },
                { id: 'full_body', label: 'Full Body' },
                { id: 'hipertrofia', label: 'Hipertrofia' },
              ].map((chip) => {
                const activeChip = plantillasFocusFilter === chip.id;
                return (
                  <button
                    key={`ff-${chip.id}`}
                    type="button"
                    onClick={() => onChangeFocusFilter?.(chip.id)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                      activeChip
                        ? 'border-[#EF4444] bg-[#DC2626] text-white'
                        : 'border-white/[0.08] bg-[#121216] text-zinc-300 hover:bg-[#18181D]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {explorarCatalogMode === 'planes' ? (
            <div className="space-y-4">
              {(() => {
                const renderExplorePlanCard = (plan, planIdx = 0) => {
                  const isCurrentlyApplied = customWeekDays.some((wd) => {
                    const assignedVal = String(customWeekSchedule?.[wd.key] || '');
                    return (
                      assignedVal.startsWith(`wp-prog-${plan.id}::`) ||
                      assignedVal.startsWith(`wp-${plan.id}-`)
                    );
                  });
                  const isSavedInLibrary = savedWeeklyPrograms.some(
                    (p) =>
                      String(p?.sourceWeeklyPlanId || '') === String(plan.id) ||
                      String(p?.id || '') === `wp-prog-${plan.id}`
                  );
                  const planDayList = customWeekDays
                    .map((wd) => ({ wd, dayObj: plan.schedule?.[wd.key] || null }))
                    .filter((item) => item.dayObj && Array.isArray(item.dayObj.exercises) && item.dayObj.exercises.length > 0);
                  const activeDaysCount = planDayList.length;
                  const firstDayExercises = (planDayList[0]?.dayObj?.exercises || [])
                    .slice(0, 3)
                    .map((ex) => ex?.name || '')
                    .filter(Boolean);

                  return (
                    <motion.div
                      key={plan.id}
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{
                        duration: 0.26,
                        delay: Math.min(planIdx, 5) * 0.045,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className={`bh-glass-panel bh-specular-top w-full rounded-[24px] p-4 space-y-3 transition ${
                        isCurrentlyApplied
                          ? '!border-emerald-500/45'
                          : 'hover:!border-white/20'
                      }`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => openProgramViewer(plan, 'catalog')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openProgramViewer(plan, 'catalog');
                          }
                        }}
                        className="space-y-2 cursor-pointer text-left"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-[#EF4444]/35 bg-[#DC2626]/12 px-2.5 py-0.5 text-[10px] font-bold text-red-200">
                              {plan.focusLabel}
                            </span>
                            <span className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular">
                              {activeDaysCount} días/sem
                            </span>
                            <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-semibold text-zinc-300 capitalize">
                              Nivel {plan.level}
                            </span>
                          </div>
                          {isCurrentlyApplied && (
                            <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                              ✓ Activo
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug break-words">
                          {plan.title}
                        </h3>
                        <p className="text-xs text-zinc-400 leading-relaxed">{plan.subtitle}</p>

                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {planDayList.map((entry, idx) => (
                            <span
                              key={`${plan.id}-pv-${idx}`}
                              className="rounded-lg border border-white/[0.07] bg-[#18181D] px-2 py-0.5 text-[10px] font-semibold text-zinc-300 leading-snug"
                            >
                              <strong className="text-white font-mono mr-1">D{idx + 1}</strong>
                              {entry.dayObj.name}
                            </span>
                          ))}
                        </div>

                        {firstDayExercises.length > 0 && (
                          <div className="text-[11px] text-zinc-400 leading-snug">
                            <span className="text-zinc-500 font-semibold">Incluye:</span>{' '}
                            {firstDayExercises.join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-[1fr_1fr_auto] gap-2 pt-1 border-t border-white/[0.06]">
                        <button
                          type="button"
                          onClick={() => openProgramViewer(plan, 'catalog')}
                          className="rounded-xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.1] py-2.5 px-2.5 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                          <span>Ver programa</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSavingTemplate}
                          onClick={async () => {
                            await onApplyWeeklyPlan?.(plan);
                            setHubActionToast({
                              message: `✓ "${plan.title}" aplicado a Mi Semana`,
                              actionLabel: 'Ver en Mi Semana',
                              targetDayKey: 'lun',
                            });
                          }}
                          className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-2.5 text-xs font-black text-white inline-flex items-center justify-center gap-1 shadow-[0_6px_16px_rgba(220,38,38,0.24)] transition cursor-pointer disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.75] shrink-0" />
                          <span>Aplicar semana</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSavingTemplate}
                          title="Guardar en Mis Rutinas sin cambiar Mi Semana"
                          onClick={async () => {
                            const res = await onSaveWeeklyProgram?.(plan);
                            if (res?.ok !== false) {
                              setHubActionToast({
                                message: `✓ "${plan.title}" guardado en Mis Rutinas`,
                                actionLabel: '',
                                targetDayKey: '',
                              });
                            }
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                            isSavedInLibrary
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
                              : 'border-white/[0.12] bg-[#18181D] text-zinc-200 hover:bg-white/[0.1]'
                          }`}
                        >
                          {isSavedInLibrary ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Plus className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="hidden sm:inline">
                            {isSavedInLibrary ? 'Guardado' : 'Guardar'}
                          </span>
                        </button>
                      </div>
                    </motion.div>
                  );
                };

                if (filteredWeeklyPlans.length === 0) {
                  const targetDaysNum = Number(plantillasDaysFilter) || 4;
                  const closestPlans = [...WEEKLY_PLANS_CATALOG]
                    .sort((a, b) => {
                      const aFocus = matchesFocusFilter(a.focus, `${a.title} ${a.subtitle}`) ? 0 : 1;
                      const bFocus = matchesFocusFilter(b.focus, `${b.title} ${b.subtitle}`) ? 0 : 1;
                      if (aFocus !== bFocus) return aFocus - bFocus;
                      return (
                        Math.abs((a.daysPerWeek || 4) - targetDaysNum) -
                        Math.abs((b.daysPerWeek || 4) - targetDaysNum)
                      );
                    })
                    .slice(0, 3);

                  return (
                    <div className="space-y-4">
                      <div className="rounded-[24px] border border-white/[0.08] bg-[#121216] p-5 text-center space-y-2.5">
                        <div className="text-sm font-black text-white">
                          No hay programas exactos con esa combinación
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          Te mostramos abajo las opciones más cercanas, o puedes ver todo el catálogo.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeSearchQuery?.('');
                            onChangeDaysFilter?.('todos');
                            onChangeFocusFilter?.('todos');
                          }}
                          className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] px-4 py-2 text-xs font-black text-white transition cursor-pointer"
                        >
                          Ver todos los programas ({WEEKLY_PLANS_CATALOG.length})
                        </button>
                      </div>

                      {closestPlans.length > 0 && (
                        <div className="space-y-3">
                          <div className="px-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                            Programas cercanos recomendados
                          </div>
                          {closestPlans.map((plan, cIdx) => renderExplorePlanCard(plan, cIdx))}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {filteredWeeklyPlans.map((plan, pIdx) => renderExplorePlanCard(plan, pIdx))}
                  </div>
                );
              })()}

              {/* Sesiones individuales (1 día) */}
              {filteredReadyTemplates.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="px-1 text-[10px] font-black uppercase tracking-[0.16em] text-zinc-400">
                    Sesiones individuales ({filteredReadyTemplates.length})
                  </div>
                  {filteredReadyTemplates.map((readyTpl, rIdx) => {
                    const exList = Array.isArray(readyTpl.exercises) ? readyTpl.exercises : [];
                    const totalSets = exList.reduce(
                      (s, item) => s + Math.max(1, Number(item?.series ?? 4) || 4),
                      0
                    );
                    const estMins =
                      readyTpl.id === 'ready-fullbody'
                        ? 45
                        : Math.max(25, Math.round(totalSets * 2.5));
                    const dist = computeMuscleDistributionPct
                      ? computeMuscleDistributionPct(exList, readyTpl.name).slice(0, 3)
                      : [];
                    const readyTarget = {
                      source: 'template',
                      key: `ready:${readyTpl.id}`,
                      templateId: readyTpl.id,
                      dayKey: readyTpl.id,
                      title: readyTpl.name,
                      exercises: exList,
                    };
                    const alreadyCloned = customTemplates.some(
                      (c) => String(c?.sourceReadyId || '') === readyTpl.id
                    );

                    return (
                      <motion.div
                        key={readyTpl.id}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{
                          duration: 0.26,
                          delay: Math.min(rIdx, 5) * 0.045,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="bh-glass-panel bh-specular-top rounded-[24px] p-4 space-y-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug break-words flex-1">
                              {readyTpl.name}
                            </h3>
                            {exList.length > 0 && onPreviewTemplate && (
                              <button
                                type="button"
                                aria-label={`Ver ejercicios y animaciones de ${readyTpl.name}`}
                                title="Ver ejercicios y animaciones"
                                onClick={() => onPreviewTemplate(readyTarget)}
                                className="h-8 w-8 rounded-full border border-white/[0.1] bg-[#18181D] text-zinc-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="text-xs font-medium text-zinc-400 bh-tabular">
                            {exList.length}{' '}
                            {exList.length === 1 ? 'ejercicio' : 'ejercicios'} · ~{estMins} min
                          </div>
                          {dist.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {dist.map((d) => (
                                <span
                                  key={`${readyTpl.id}-chip-${d.muscle}`}
                                  className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 bh-tabular"
                                >
                                  {d.muscle} {d.pct}%
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {dist.length > 0 && (
                          <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06] gap-[1px]">
                            {dist.map((d, dIdx) => (
                              <motion.div
                                key={`${readyTpl.id}-bar-${d.muscle}`}
                                initial={{ width: 0 }}
                                whileInView={{ width: `${d.pct}%` }}
                                viewport={{ once: true, amount: 0.2 }}
                                transition={{
                                  type: 'spring',
                                  stiffness: 260,
                                  damping: 28,
                                  delay: dIdx * 0.05,
                                }}
                                className={`h-full rounded-full bg-gradient-to-r ${
                                  BAR_GRADIENTS[dIdx % BAR_GRADIENTS.length]
                                }`}
                              />
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => onUseTemplateToday?.(readyTarget)}
                            className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                            <span>Entrenar</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSavingTemplate}
                            onClick={async () => {
                              const cloned = {
                                id: `tpl-${Date.now()}`,
                                sourceReadyId: readyTpl.id,
                                name: readyTpl.name,
                                updatedAt: new Date().toISOString(),
                                exercises: exList.map((item, idx) => ({
                                  ...item,
                                  uid: `TPL-EX-${Date.now()}-${idx}`,
                                })),
                              };
                              const saveRes = await onSaveCustomTemplates?.([
                                cloned,
                                ...customTemplates,
                              ]);
                              if (saveRes?.ok !== false) {
                                setHubActionToast({
                                  message: `✓ "${readyTpl.name}" guardada en Mis Rutinas`,
                                  actionLabel: '',
                                  targetDayKey: '',
                                });
                              }
                            }}
                            className={`rounded-xl border py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                              alreadyCloned
                                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20'
                                : 'border-white/[0.12] bg-[#18181D] text-zinc-100 hover:bg-white/[0.1]'
                            }`}
                          >
                            {alreadyCloned ? (
                              <>
                                <Check className="h-3.5 w-3.5 shrink-0" />
                                <span>Guardada</span>
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5 shrink-0" />
                                <span>Guardar</span>
                              </>
                            )}
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold text-zinc-400">
                  Rutinas compartidas en {effectiveGymName || 'tu gimnasio'}
                </span>
                <button
                  type="button"
                  onClick={onLoadSharedRoutines}
                  disabled={isLoadingSharedRoutines}
                  className="h-7 w-7 rounded-full border border-white/[0.1] bg-[#121216] flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Actualizar rutinas de la comunidad"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      isLoadingSharedRoutines ? 'animate-spin text-[#EF4444]' : ''
                    }`}
                  />
                </button>
              </div>

              {sharedRoutinesErrorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-200"
                >
                  ⚠️ {sharedRoutinesErrorMsg}
                </div>
              )}

              {isLoadingSharedRoutines && filteredSharedRoutines.length === 0 ? (
                <div className="rounded-[24px] border border-white/[0.08] bg-[#121216] p-6 text-center text-xs font-semibold text-zinc-400">
                  Cargando rutinas de la comunidad...
                </div>
              ) : filteredSharedRoutines.length === 0 ? (
                <div className="rounded-[24px] border border-white/[0.08] bg-[#121216] p-6 text-center space-y-2.5">
                  <div className="h-10 w-10 rounded-2xl border border-white/[0.08] bg-[#18181D] mx-auto flex items-center justify-center text-zinc-300">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="text-sm font-black text-white">
                    {sharedRoutines.length === 0
                      ? 'Aún no hay rutinas compartidas'
                      : 'Sin rutinas compartidas con ese filtro'}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                    Sé el primero en compartir desde <strong className="text-white">Mis Rutinas</strong>{' '}
                    o <strong className="text-white">Mi Semana</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredSharedRoutines.map((sr, srIdx) => {
                    const isCoach = String(sr.author_role || '').toLowerCase() === 'coach';
                    const isWeekly = String(sr.routine_type || '').toLowerCase() === 'weekly';
                    const copies = Math.max(0, Number(sr.copies_count) || 0);
                    const daysNum = Math.max(1, Number(sr.days_per_week) || 1);
                    const authorName = String(sr.author_name || 'Socio').trim() || 'Socio';
                    const authorAvatar = String(
                      sr.payload?.authorAvatar || sr.payload?.author_avatar || ''
                    ).trim();
                    const isMine =
                      Boolean(String(currentMemberId || '').trim()) &&
                      String(sr.author_id || '').trim() === String(currentMemberId).trim();
                    const isUsingThis = usingSharedRoutineId === sr.id;
                    const isDeletingThis = deletingSharedRoutineId === sr.id;

                    const weeklyDaysPreview = isWeekly
                      ? customWeekDays
                          .map((wd) => {
                            const dObj = sr.payload?.schedule?.[wd.key];
                            if (!dObj || !Array.isArray(dObj.exercises) || dObj.exercises.length === 0) {
                              return null;
                            }
                            return {
                              key: wd.key,
                              pill: wd.pill,
                              name: dObj.name || wd.label,
                              exercises: dObj.exercises,
                            };
                          })
                          .filter(Boolean)
                      : [];
                    const allSharedExs = isWeekly
                      ? weeklyDaysPreview.flatMap((d) => d.exercises)
                      : Array.isArray(sr.payload?.exercises)
                      ? sr.payload.exercises
                      : [];
                    const muscleTags = computeMuscleDistributionPct
                      ? computeMuscleDistributionPct(allSharedExs, sr.focus || sr.title || '').slice(0, 3)
                      : [];

                    return (
                      <motion.div
                        key={sr.id}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{
                          duration: 0.26,
                          delay: Math.min(srIdx, 5) * 0.045,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`bh-glass-panel bh-specular-top rounded-[24px] p-4 space-y-3 ${
                          isCoach ? '!border-amber-400/30' : ''
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {authorAvatar ? (
                                <img
                                  src={authorAvatar}
                                  alt={authorName}
                                  className="h-7 w-7 rounded-full object-cover border border-white/15 shrink-0"
                                />
                              ) : (
                                <div className="h-7 w-7 rounded-full border border-white/15 bg-[#18181D] text-[11px] font-black text-white flex items-center justify-center shrink-0">
                                  {authorName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-zinc-200 truncate">
                                  Publicado por <span className="text-white">{authorName}</span>
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] font-semibold text-zinc-400 shrink-0 bh-tabular">
                              {copies} {copies === 1 ? 'uso' : 'usos'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isCoach && (
                              <span className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                                COACH
                              </span>
                            )}
                            <span className="rounded-full border border-[#EF4444]/35 bg-[#DC2626]/12 px-2.5 py-0.5 text-[10px] font-black text-red-200 bh-tabular">
                              {isWeekly
                                ? `${weeklyDaysPreview.length || daysNum} días/sem`
                                : `${allSharedExs.length} ej.`}
                            </span>
                            {sr.focus && (
                              <span className="rounded-full border border-white/[0.08] bg-[#18181D] px-2.5 py-0.5 text-[10px] font-bold text-zinc-200">
                                {sr.focus}
                              </span>
                            )}
                            {muscleTags.map((m) => (
                              <span
                                key={`${sr.id}-m-${m.muscle}`}
                                className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-zinc-300"
                              >
                                {m.muscle}
                              </span>
                            ))}
                          </div>

                          <h3 className="text-sm sm:text-base font-black tracking-tight text-white leading-snug break-words">
                            {sr.title}
                          </h3>

                          {sr.description && (
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {sr.description}
                            </p>
                          )}

                          {weeklyDaysPreview.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {weeklyDaysPreview.map((d, dIdx) => (
                                <span
                                  key={`${sr.id}-dpv-${d.key}-${dIdx}`}
                                  className="rounded-lg border border-white/[0.07] bg-[#18181D] px-2 py-0.5 text-[10px] font-semibold text-zinc-300 leading-snug"
                                >
                                  <strong className="text-white font-mono mr-1">
                                    {d.pill} / D{dIdx + 1}:
                                  </strong>
                                  {d.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {isWeekly ? (
                          <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                                onClick={() => openProgramViewer(sr, 'shared_weekly')}
                                className="rounded-xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.1] py-2.5 px-2.5 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                              >
                                <Eye className="h-3.5 w-3.5 shrink-0" />
                                <span>Ver días</span>
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                                onClick={() => onSaveSharedWeekly?.(sr)}
                                className="rounded-xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.1] py-2.5 px-2.5 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5 shrink-0" />
                                <span>Guardar en Mis Rutinas</span>
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                              onClick={() => onUseSharedRoutine?.(sr)}
                              className="w-full rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 shadow-[0_6px_16px_rgba(220,38,38,0.24)] transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5 stroke-[2.75] shrink-0" />
                              <span>
                                {isUsingThis ? 'Aplicando...' : 'Aplicar toda la semana'}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/[0.06]">
                            <button
                              type="button"
                              disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                              onClick={() => onSaveSharedWeekly?.(sr)}
                              className="rounded-xl border border-white/[0.12] bg-[#18181D] hover:bg-white/[0.1] py-2.5 px-2.5 text-xs font-bold text-zinc-100 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5 shrink-0" />
                              <span>Guardar en Mis Rutinas</span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                              onClick={() => onUseSharedRoutine?.(sr)}
                              className="rounded-xl bg-[#DC2626] hover:bg-[#EF4444] py-2.5 px-3 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5 shrink-0" />
                              <span>{isUsingThis ? 'Aplicando...' : 'Entrenar hoy'}</span>
                            </button>
                          </div>
                        )}

                        {isMine && (
                          <button
                            type="button"
                            disabled={Boolean(usingSharedRoutineId || deletingSharedRoutineId)}
                            onClick={() => onDeleteSharedRoutine?.(sr)}
                            className="w-full rounded-xl border border-red-500/30 bg-red-500/[0.08] hover:bg-red-500/15 py-2 px-3 text-[11px] font-bold text-red-200 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {isDeletingThis ? 'Quitando...' : 'Quitar de Comunidad'}
                            </span>
                          </button>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {renderImportModals()}
    </div>
  );
}

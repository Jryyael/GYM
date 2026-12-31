import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Dumbbell,
  Flame,
  Globe,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import {
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_GROUPS,
  EXERCISE_GROUP_CALISTHENICS,
  EXERCISE_MUSCLE_GROUPS,
  ROUTINE_METHODOLOGIES,
  buildGroupedExerciseCatalog,
  buildMethodologyRoutineDays,
  hydrateRoutineDaysWithCatalog,
  parseVoiceRoutineTranscript,
} from '../utils/exerciseCatalog';
import { parseRoutineText } from '../utils/routineTextParser';
import {
  normalizeSupersetGroups,
  resolveSupersetSequenceMeta,
  toggleLinkNextSuperset,
} from '../utils/routineAnalyzer';
import CoachWarmupBanner from './CoachWarmupBanner';
import { normalizeText } from '../utils/memberEnrich';

const SERIES_QUICK_OPTIONS = ['3', '4', '5'];
const REPS_QUICK_OPTIONS = ['10', '12', '15', 'Al fallo', '15 min'];
const REST_QUICK_OPTIONS = ['45s', '60s', '90s', '120s'];
const GOALS = ['Hipertrofia', 'Pérdida de grasa', 'Fuerza', 'Acondicionamiento'];

function createEmptyDay(dayIndex = 1) {
  return {
    dayIndex,
    label: `Día ${dayIndex}`,
    focus: '',
    exercises: [],
  };
}

function cloneDays(days = []) {
  if (!Array.isArray(days) || days.length === 0) {
    return [createEmptyDay(1)];
  }
  return days.map((d, idx) => ({
    dayIndex: idx + 1,
    dayKey: d?.dayKey || '',
    label: d?.dayLabel || d?.label || `Día ${idx + 1}`,
    focus: d?.focusLabel || d?.focus || '',
    grupos: Array.isArray(d?.grupos) ? d.grupos : [],
    exercises: Array.isArray(d?.exercises)
      ? d.exercises.map((ex, eIdx) => {
          const restSecs = Number(ex?.rest_seconds ?? ex?.descansoSeg) || parseInt(String(ex?.rest || '60'), 10) || 60;
          const noteStr = String(ex?.notes ?? ex?.notas ?? '');
          return {
            id: ex?.id ? String(ex.id) : undefined,
            uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}-${Date.now()}`,
            sourceType: ex?.sourceType === 'calistenia' || !ex?.machineId ? 'calistenia' : 'machine',
            machineId: ex?.machineId || null,
            category: ex?.category || ex?.muscle_group || ex?.grupoMuscular || '',
            muscle_group: ex?.muscle_group || ex?.grupoMuscular || ex?.muscle || '',
            grupoMuscular: ex?.grupoMuscular || ex?.muscle_group || '',
            equipment_type: ex?.equipment_type || '',
            machine_name: ex?.machine_name || '',
            patronMovimiento: ex?.patronMovimiento || ex?.equipment_type || '',
            name: ex?.name || ex?.nombre || ex?.ejercicio || ex?.exercise_name || 'Ejercicio',
            series: String(ex?.series || '4'),
            reps: String(ex?.reps || '12'),
            rir: String(ex?.rir || ''),
            rest: String(ex?.rest || ex?.descanso || `${restSecs}s`),
            rest_seconds: restSecs,
            descansoSeg: restSecs,
            supersetGroup: ex?.supersetGroup ?? null,
            tempo: String(ex?.tempo || '').trim(),
            dropset: Boolean(ex?.dropset || ex?.drop_set),
            notes: noteStr,
            notas: noteStr,
            ordenOriginal: Number(ex?.ordenOriginal) || eIdx + 1,
            ordenFinal: Number(ex?.ordenFinal) || eIdx + 1,
          };
        })
      : [],
  }));
}

function mapAiDaysToBuilderDays(aiDays = []) {
  if (!Array.isArray(aiDays) || aiDays.length === 0) {
    return [createEmptyDay(1)];
  }
  return aiDays.map((d, dIdx) => ({
    dayIndex: dIdx + 1,
    dayKey: String(d?.dayKey || '').trim(),
    label: String(d?.dayLabel || d?.label || `Día ${dIdx + 1}`).trim(),
    focus: String(d?.focusLabel || d?.focus || '').trim(),
    grupos: Array.isArray(d?.grupos) ? d.grupos : [],
    exercises: Array.isArray(d?.exercises)
      ? d.exercises.map((ex, eIdx) => {
          const restSecs = Number(ex?.rest_seconds ?? ex?.descansoSeg) || 90;
          const equip = String(ex?.equipment_type || '').trim();
          const noteStr = String(ex?.notas ?? ex?.notes ?? '').trim();
          const muscle = String(ex?.muscle_group || ex?.grupoMuscular || 'General').trim();
          return {
            id: ex?.id ? String(ex.id) : undefined,
            uid: ex?.uid || `AI-${dIdx + 1}-${eIdx + 1}-${Date.now()}`,
            sourceType: /peso corporal/i.test(equip) ? 'calistenia' : 'machine',
            machineId: ex?.id ? String(ex.id) : null,
            category: muscle,
            muscle_group: muscle,
            grupoMuscular: muscle,
            equipment_type: equip,
            machine_name: String(ex?.machine_name || '').trim(),
            patronMovimiento: String(ex?.patronMovimiento || equip || '').trim(),
            name: String(ex?.name || ex?.ejercicio || ex?.exercise_name || `Ejercicio ${eIdx + 1}`).trim(),
            series: String(ex?.series ?? '4'),
            reps: String(ex?.reps || '10-12'),
            rir: String(ex?.rir || '').trim(),
            rest: `${restSecs}s`,
            rest_seconds: restSecs,
            descansoSeg: restSecs,
            supersetGroup: ex?.supersetGroup ?? null,
            tempo: String(ex?.tempo || '').trim(),
            dropset: Boolean(ex?.dropset || ex?.drop_set),
            notes: noteStr,
            notas: noteStr,
            ordenOriginal: Number(ex?.ordenOriginal) || eIdx + 1,
            ordenFinal: Number(ex?.ordenFinal) || eIdx + 1,
          };
        })
      : [],
  }));
}

function formatCoachOptionLabel(name = '') {
  const clean = String(name || '').trim();
  if (!clean) return 'Coach';
  if (/^(?:coach\b|admin\b|administrador\b)/i.test(clean)) return clean;
  return `Coach ${clean}`;
}

export default function GuidedRoutineBuilder({
  mode = 'admin', // 'admin' | 'coach'
  embeddedInAdmin = false,
  members = [],
  machines = [],
  gymExercises = [],
  coaches = [],
  coachSession = null,
  activeUser = null,
  memberRoutines = [],
  frequencyRequests = [],
  initialMode = 'general', // 'general' | 'member'
  initialMemberId = '',
  gymId = 'default',
  theme,
  onSaveMemberRoutine,
}) {
  const isCoachPanel = mode === 'coach';
  const isLight = Boolean(embeddedInAdmin && !isCoachPanel);

  const exerciseCatalog = useMemo(
    () => buildGroupedExerciseCatalog(machines, gymExercises),
    [machines, gymExercises]
  );

  const activeCoaches = useMemo(
    () => (coaches || []).filter((c) => c && c.is_active !== false),
    [coaches]
  );

  const lockedCoachName = useMemo(() => {
    if (isCoachPanel) {
      return String(coachSession?.name || activeUser?.nombre || 'Coach').trim();
    }
    return '';
  }, [isCoachPanel, coachSession?.name, activeUser?.nombre]);

  const [targetType, setTargetType] = useState(
    initialMemberId ? 'member' : initialMode === 'member' ? 'member' : 'general'
  );
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState(
    initialMemberId || members[0]?.id || ''
  );

  const [assigneeChoice, setAssigneeChoice] = useState(() => {
    if (isCoachPanel) return 'session_coach';
    if (activeCoaches.length > 0) return `coach:${activeCoaches[0].id}`;
    return 'admin';
  });

  const generalTemplates = useMemo(
    () =>
      (memberRoutines || []).filter(
        (r) => Boolean(r?.is_general) && Array.isArray(r?.days) && r.days.length > 0
      ),
    [memberRoutines]
  );

  const [selectedGeneralTemplateId, setSelectedGeneralTemplateId] = useState('');

  const existingGeneralRoutine = useMemo(() => {
    if (selectedGeneralTemplateId) {
      const hit = generalTemplates.find(
        (r) => String(r.id || '') === String(selectedGeneralTemplateId)
      );
      if (hit) return hit;
    }
    return generalTemplates[0] || null;
  }, [generalTemplates, selectedGeneralTemplateId]);

  const selectedMember = useMemo(
    () => (members || []).find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId]
  );

  const memberMaxRoutines = Math.max(1, Math.min(4, Number(selectedMember?.max_routines) || 1));

  const existingMemberRoutines = useMemo(() => {
    if (!selectedMemberId) return [];
    return (memberRoutines || []).filter(
      (r) => !r?.is_general && String(r?.member_id || '') === String(selectedMemberId)
    );
  }, [memberRoutines, selectedMemberId]);

  const [selectedRoutineSlotId, setSelectedRoutineSlotId] = useState('');

  useEffect(() => {
    setSelectedRoutineSlotId(existingMemberRoutines[0]?.id || '');
  }, [selectedMemberId, existingMemberRoutines.length]);

  const existingMemberRoutine = useMemo(() => {
    if (selectedRoutineSlotId === '__new__') return null;
    return (
      existingMemberRoutines.find((r) => String(r.id) === String(selectedRoutineSlotId)) ||
      existingMemberRoutines[0] ||
      null
    );
  }, [existingMemberRoutines, selectedRoutineSlotId]);

  const currentLoadedRoutine = targetType === 'general' ? existingGeneralRoutine : existingMemberRoutine;

  const [title, setTitle] = useState('Rutina General del Gimnasio');
  const [goal, setGoal] = useState('Hipertrofia');
  const [methodologyId, setMethodologyId] = useState('weider');
  const [aiMethodologyName, setAiMethodologyName] = useState('');
  const [routineNotes, setRoutineNotes] = useState('');
  const [days, setDays] = useState(() => [createEmptyDay(1)]);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [selectedMuscleFilter, setSelectedMuscleFilter] = useState('Todos');
  const [selectedEquipmentFilter, setSelectedEquipmentFilter] = useState('Todos');
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [resolveOpenRequests, setResolveOpenRequests] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Copiloto IA (borrador para revisión del Coach)
  const [aiDaysPerWeek, setAiDaysPerWeek] = useState(4);
  const [aiSessionMinutes, setAiSessionMinutes] = useState(60);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiDraftBanner, setAiDraftBanner] = useState('');

  // Navegación limpia en 3 pestañas + Copiloto IA colapsable + Importador de texto
  const [builderTab, setBuilderTab] = useState('catalog'); // 'catalog' | 'import' | 'plan'
  const [aiExpanded, setAiExpanded] = useState(false);
  const [importRawText, setImportRawText] = useState('');
  const [importError, setImportError] = useState('');
  const [importNotes, setImportNotes] = useState([]);
  const [importBlocks, setImportBlocks] = useState(null);
  const [catalogAddedFlashUid, setCatalogAddedFlashUid] = useState('');

  // Voice Dictation (es-MX) state
  const recognitionRef = useRef(null);
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const [showManualVoiceBox, setShowManualVoiceBox] = useState(false);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  useEffect(() => {
    if (initialMemberId) {
      setTargetType('member');
      setSelectedMemberId(initialMemberId);
    } else if (isLight) {
      setTargetType('general');
      setSelectedMemberId('');
    }
  }, [initialMemberId, isLight]);

  useEffect(() => {
    if (isCoachPanel) {
      setAssigneeChoice('session_coach');
      return;
    }
    if (assigneeChoice.startsWith('coach:')) {
      const cid = assigneeChoice.slice(6);
      if (!activeCoaches.some((c) => c.id === cid)) {
        setAssigneeChoice(activeCoaches[0] ? `coach:${activeCoaches[0].id}` : 'admin');
      }
    }
  }, [isCoachPanel, activeCoaches, assigneeChoice]);

  useEffect(() => {
    setFeedback(null);
    setAiError('');
    setAiDraftBanner('');
    setAiMethodologyName('');
    if (currentLoadedRoutine) {
      const matchedMeth =
        ROUTINE_METHODOLOGIES.find(
          (m) =>
            normalizeText(m.name) === normalizeText(currentLoadedRoutine.methodology || '') ||
            m.id === currentLoadedRoutine.methodology
        ) || ROUTINE_METHODOLOGIES[0];
      setMethodologyId(matchedMeth.id);
      if (
        currentLoadedRoutine.methodology &&
        normalizeText(matchedMeth.name) !== normalizeText(currentLoadedRoutine.methodology)
      ) {
        setAiMethodologyName(String(currentLoadedRoutine.methodology).trim());
      }
      setGoal(currentLoadedRoutine.goal || matchedMeth.goal || 'Hipertrofia');
      setTitle(
        currentLoadedRoutine.title ||
          (targetType === 'general' ? 'Rutina General del Gimnasio' : 'Rutina Personalizada')
      );
      setRoutineNotes(String(currentLoadedRoutine.notes || '').trim());
      const cloned = hydrateRoutineDaysWithCatalog(cloneDays(currentLoadedRoutine.days), gymExercises);
      setDays(cloned);
      const loadedLen = Number(currentLoadedRoutine.days_per_week || cloned.length) || 4;
      setAiDaysPerWeek([3, 4, 5, 6].includes(loadedLen) ? loadedLen : 4);
      setActiveDayIdx(0);
      if (!isCoachPanel) {
        if (currentLoadedRoutine.assigned_by_role === 'Admin' || /^admin$/i.test(currentLoadedRoutine.assigned_by_name || '')) {
          setAssigneeChoice('admin');
        } else {
          const hitCoach = activeCoaches.find(
            (c) =>
              String(c.name || '').trim().toLowerCase() ===
              String(currentLoadedRoutine.assigned_by_name || '').trim().toLowerCase()
          );
          if (hitCoach) setAssigneeChoice(`coach:${hitCoach.id}`);
        }
      }
    } else {
      setTitle(
        targetType === 'general'
          ? 'Rutina General del Gimnasio'
          : `Rutina de ${selectedMember?.nombre || 'Socio'}`
      );
      setRoutineNotes('');
      setDays([createEmptyDay(1)]);
      setAiDaysPerWeek(4);
      setActiveDayIdx(0);
    }
  }, [targetType, selectedMemberId, currentLoadedRoutine?.id]);

  const handleLoadGeneralTemplate = (templateId) => {
    const cleanId = String(templateId || '').trim();
    if (!cleanId) {
      setSelectedGeneralTemplateId('');
      return;
    }
    const tpl = generalTemplates.find((r) => String(r.id || '') === cleanId);
    if (!tpl) return;
    setSelectedGeneralTemplateId(cleanId);
    const matchedMeth =
      ROUTINE_METHODOLOGIES.find(
        (m) =>
          normalizeText(m.name) === normalizeText(tpl.methodology || '') ||
          m.id === tpl.methodology
      ) || ROUTINE_METHODOLOGIES[0];
    setMethodologyId(matchedMeth.id);
    if (tpl.methodology && normalizeText(matchedMeth.name) !== normalizeText(tpl.methodology)) {
      setAiMethodologyName(String(tpl.methodology).trim());
    } else {
      setAiMethodologyName('');
    }
    setGoal(tpl.goal || matchedMeth.goal || 'Hipertrofia');
    if (targetType === 'general') {
      setTitle(tpl.title || 'Rutina General del Gimnasio');
    } else {
      setTitle(tpl.title || `${tpl.methodology || matchedMeth.name} · ${selectedMember?.nombre || 'Socio'}`);
    }
    setRoutineNotes(String(tpl.notes || '').trim());
    const cloned = cloneDays(tpl.days);
    setDays(cloned);
    setAiDaysPerWeek([3, 4, 5, 6].includes(cloned.length) ? cloned.length : 4);
    setActiveDayIdx(0);
    setFeedback({
      ok: true,
      message: `Plantilla "${tpl.title || tpl.methodology}" cargada (${cloned.length} días).`,
    });
  };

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

  const openRequestsForSelectedMember = useMemo(() => {
    if (targetType !== 'member' || !selectedMemberId) return [];
    return (frequencyRequests || []).filter((req) => {
      const mid = String(req?.memberId || req?.member_id || '');
      const st = String(req?.status || req?.estado || 'pendiente').toLowerCase();
      return mid === String(selectedMemberId) && (st === 'pendiente' || st === 'en_proceso');
    });
  }, [frequencyRequests, targetType, selectedMemberId]);

  const requestNoteSuggestion = useMemo(() => {
    if (!openRequestsForSelectedMember.length) return '';
    const latest = openRequestsForSelectedMember[0];
    const parts = [
      latest?.notes || latest?.nota || '',
      latest?.request_type || latest?.requestType || '',
    ]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    return Array.from(new Set(parts)).join(' · ').slice(0, 400);
  }, [openRequestsForSelectedMember]);

  useEffect(() => {
    setAiError('');
    setAiPrompt(requestNoteSuggestion);
  }, [selectedMemberId, targetType, requestNoteSuggestion]);

  const resolvedAssignee = useMemo(() => {
    if (isCoachPanel) {
      return {
        name: lockedCoachName.replace(/^coach\s+/i, '').trim() || lockedCoachName,
        role: 'Coach',
      };
    }
    if (assigneeChoice === 'admin') {
      return { name: 'Admin', role: 'Admin' };
    }
    if (assigneeChoice.startsWith('coach:')) {
      const cid = assigneeChoice.slice(6);
      const found = activeCoaches.find((c) => c.id === cid);
      if (found) {
        return {
          name: String(found.name || 'Coach').replace(/^coach\s+/i, '').trim() || found.name,
          role: 'Coach',
        };
      }
    }
    return { name: 'Admin', role: 'Admin' };
  }, [isCoachPanel, lockedCoachName, assigneeChoice, activeCoaches]);

  const activeMethodology = useMemo(
    () =>
      ROUTINE_METHODOLOGIES.find((m) => m.id === methodologyId) || ROUTINE_METHODOLOGIES[0],
    [methodologyId]
  );

  const activeDay = days[activeDayIdx] || days[0] || createEmptyDay(1);

  const visibleCatalogItems = useMemo(() => {
    const base =
      selectedCategory === 'Todos'
        ? exerciseCatalog.all || []
        : exerciseCatalog.byGroup[selectedCategory] || [];
    const q = normalizeText(exerciseSearch);
    return base.filter((item) => {
      if (selectedMuscleFilter !== 'Todos' && item.muscle_group !== selectedMuscleFilter) {
        return false;
      }
      if (selectedEquipmentFilter !== 'Todos' && item.equipment_type !== selectedEquipmentFilter) {
        return false;
      }
      if (!q) return true;
      return normalizeText(
        `${item.name} ${item.muscle_group || ''} ${item.machine_name || ''} ${item.equipment_type || ''} ${item.notes || ''}`
      ).includes(q);
    });
  }, [
    exerciseCatalog,
    selectedCategory,
    selectedMuscleFilter,
    selectedEquipmentFilter,
    exerciseSearch,
  ]);

  const handleApplyMethodologyTemplate = (tpl) => {
    setMethodologyId(tpl.id);
    setAiMethodologyName('');
    setAiDraftBanner('');
    setAiError('');
    setGoal(tpl.goal);
    const nextDays = buildMethodologyRoutineDays({
      methodologyId: tpl.id,
      daysCount: tpl.daysPerWeek,
      catalog: exerciseCatalog,
    });
    setDays(nextDays);
    setActiveDayIdx(0);
    setTitle(
      targetType === 'general'
        ? `Rutina General · ${tpl.name}`
        : `${tpl.name} · ${selectedMember?.nombre || 'Socio'}`
    );
    setFeedback({
      ok: true,
      message: `Plantilla "${tpl.name}" cargada con ${nextDays.length} días listos para editar.`,
    });
  };

  const handleAddDay = () => {
    setDays((prev) => {
      const nextIdx = prev.length + 1;
      const next = [...prev, createEmptyDay(nextIdx)];
      setActiveDayIdx(next.length - 1);
      return next;
    });
  };

  const handleRemoveDay = (idxToRemove) => {
    if (days.length <= 1) return;
    setDays((prev) => {
      const filtered = prev
        .filter((_, idx) => idx !== idxToRemove)
        .map((d, idx) => ({ ...d, dayIndex: idx + 1, label: `Día ${idx + 1}` }));
      setActiveDayIdx((curr) => Math.max(0, Math.min(curr, filtered.length - 1)));
      return filtered;
    });
  };

  const handleAddCatalogItem = (item) => {
    const newExercise = {
      uid: `EX-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sourceType: item.sourceType,
      machineId: item.machineId,
      category: item.category,
      muscle_group: item.muscle_group || item.muscle || '',
      equipment_type: item.equipment_type || '',
      machine_name: item.machine_name || '',
      name: item.name,
      series: item.defaultSeries || '4',
      reps: item.defaultReps || (/cardio/i.test(item.name) ? '15 min' : '12'),
      rest: item.defaultRest || activeMethodology.defaultRest || '60s',
      notes: item.notes || '',
    };
    setDays((prev) =>
      prev.map((day, idx) =>
        idx === activeDayIdx
          ? {
              ...day,
              exercises: normalizeSupersetGroups([...(day.exercises || []), newExercise]),
            }
          : day
      )
    );
    setCatalogAddedFlashUid(String(item.key || item.name || ''));
    setTimeout(() => setCatalogAddedFlashUid(''), 1200);
    setFeedback(null);
  };

  const handleUpdateExercise = (exUid, patch) => {
    setDays((prev) =>
      prev.map((day, idx) =>
        idx !== activeDayIdx
          ? day
          : {
              ...day,
              exercises: (day.exercises || []).map((ex) =>
                ex.uid === exUid ? { ...ex, ...patch } : ex
              ),
            }
      )
    );
  };

  const handleRemoveExercise = (exUid) => {
    setDays((prev) =>
      prev.map((day, idx) =>
        idx !== activeDayIdx
          ? day
          : {
              ...day,
              exercises: (day.exercises || []).filter((ex) => ex.uid !== exUid),
            }
      )
    );
  };

  const appendParsedVoiceExercises = (spokenText) => {
    const parsed = parseVoiceRoutineTranscript(
      spokenText,
      exerciseCatalog,
      activeMethodology.defaultRest || '60s'
    );
    if (parsed.length === 0) {
      setVoiceStatus(
        'No se detectaron ejercicios claros. Ejemplo: "Press inclinado con mancuernas 4 de 10, lagartijas 3 de 15, fondos 4 de 12".'
      );
      return 0;
    }
    setDays((prev) =>
      prev.map((day, idx) =>
        idx === activeDayIdx
          ? { ...day, exercises: [...(day.exercises || []), ...parsed] }
          : day
      )
    );
    setVoiceStatus(
      `Se agregaron ${parsed.length} ejercicio(s) dictados al ${activeDay.label}. Puedes editar series, reps o descanso.`
    );
    return parsed.length;
  };

  const handleToggleVoiceDictation = () => {
    if (isListeningVoice && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListeningVoice(false);
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : null;

    if (!SpeechRecognitionCtor) {
      setShowManualVoiceBox(true);
      setVoiceStatus(
        'Tu navegador o WebView no expone Web Speech API (es-MX). Escribe o dicta usando el teclado abajo para convertir tu texto a filas.'
      );
      return;
    }

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = 'es-MX';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;

      let latestText = '';
      setVoiceTranscript('');
      setVoiceStatus(
        'Escuchando en español (es-MX)... Di por ejemplo: "Press inclinado con mancuernas 4 de 10, lagartijas 3 de 15, fondos 4 de 12".'
      );
      setIsListeningVoice(true);

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i][0]?.transcript || '';
        }
        latestText = combined.trim();
        setVoiceTranscript(latestText);
      };

      recognition.onerror = (ev) => {
        setIsListeningVoice(false);
        setShowManualVoiceBox(true);
        const errType = ev?.error || 'error';
        setVoiceStatus(
          errType === 'not-allowed' || errType === 'service-not-allowed'
            ? 'Permiso de micrófono denegado. Actívalo en Windows/navegador o usa el recuadro rápido abajo.'
            : `No se pudo completar el dictado (${errType}). Puedes intentarlo de nuevo o escribirlo abajo.`
        );
      };

      recognition.onend = () => {
        setIsListeningVoice(false);
        if (latestText) {
          appendParsedVoiceExercises(latestText);
        }
      };

      recognition.start();
    } catch (err) {
      setIsListeningVoice(false);
      setShowManualVoiceBox(true);
      setVoiceStatus(
        err?.message || 'Error iniciando el micrófono (es-MX). Usa la caja de texto rápida abajo.'
      );
    }
  };

  const handleGenerateAiDraft = async () => {
    if (isGeneratingAi) return;
    setAiError('');
    setAiDraftBanner('');

    if (targetType !== 'member' || !selectedMemberId) {
      setAiError(
        'Selecciona "Socio Específico" y elige un socio primero para generar un borrador personalizado con IA.'
      );
      return;
    }

    setIsGeneratingAi(true);
    try {
      const response = await fetch('/api/ai-routine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gym_id: gymId || 'default',
          member_id: selectedMemberId,
          mode: 'coach_draft',
          days_per_week: Number(aiDaysPerWeek) || 4,
          session_minutes: Number(aiSessionMinutes) || 60,
          user_prompt: aiPrompt.trim(),
        }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok || !payload?.ok || !payload?.routine) {
        setAiError(
          payload?.error ||
            payload?.message ||
            `No se pudo generar el borrador (HTTP ${response.status}).`
        );
        return;
      }

      const { routine } = payload;
      const mappedDays = mapAiDaysToBuilderDays(routine.days);
      const nextMethodology = String(routine.methodology || '').trim();
      const matchedTpl = ROUTINE_METHODOLOGIES.find(
        (m) =>
          normalizeText(m.name) === normalizeText(nextMethodology) ||
          normalizeText(nextMethodology).includes(normalizeText(m.name))
      );

      if (matchedTpl) {
        setMethodologyId(matchedTpl.id);
      }
      setAiMethodologyName(nextMethodology);
      setTitle(
        String(routine.title || '').trim() ||
          `${nextMethodology || 'Plan IA'} · ${selectedMember?.nombre || selectedMember?.name || 'Socio'}`
      );
      setRoutineNotes(String(routine.coach_summary || routine.notes || '').trim());
      setDays(mappedDays);
      setActiveDayIdx(0);
      setBuilderTab('plan');
      setFeedback(null);
      setAiDraftBanner(
        `Borrador IA cargado (${mappedDays.length} días${
          nextMethodology ? ` · ${nextMethodology}` : ''
        }). Revísalo en Plan semanal y guarda cuando esté listo.`
      );
    } catch (err) {
      setAiError(
        err?.message || 'Error de red conectando con el Copiloto IA. Verifica tu conexión.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleSave = async () => {
    setFeedback(null);
    if (targetType === 'member' && !selectedMemberId) {
      setFeedback({ ok: false, message: 'Selecciona un socio antes de guardar la rutina.' });
      return;
    }
    const nonEmptyDays = days.filter((d) => Array.isArray(d.exercises) && d.exercises.length > 0);
    if (nonEmptyDays.length === 0) {
      setFeedback({
        ok: false,
        message: 'Agrega al menos un ejercicio (por clic, plantilla o dictado por voz) antes de guardar.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const normalizedDaysConfig = nonEmptyDays.map((d, idx) => {
        const cleanExs = normalizeSupersetGroups(d.exercises || []).map((ex, eIdx) => {
          const restSecs =
            Number(ex?.rest_seconds ?? ex?.descansoSeg ?? parseInt(String(ex?.rest || '90'), 10)) ||
            90;
          return {
            ...ex,
            uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}`,
            rest_seconds: restSecs,
            descansoSeg: restSecs,
            rest: `${restSecs}s`,
            tempo: String(ex?.tempo || '').trim(),
            dropset: Boolean(ex?.dropset || ex?.drop_set),
          };
        });
        return {
          dayIndex: idx + 1,
          dayKey: d.dayKey || '',
          label: d.label || `Día ${idx + 1}`,
          focus: d.focus || '',
          grupos: Array.isArray(d.grupos) ? d.grupos : [],
          exercises: cleanExs,
        };
      });

      const flattenedExercises = normalizedDaysConfig.flatMap((d) =>
        (d.exercises || []).map((ex) => ({
          ...ex,
          dayIndex: d.dayIndex,
          dayLabel: d.label,
          dayFocus: d.focus,
        }))
      );

      const isCreatingSlot =
        targetType === 'member' &&
        (selectedRoutineSlotId === '__new__' || existingMemberRoutines.length === 0) &&
        existingMemberRoutines.length < memberMaxRoutines;

      const resolvedMethodology = aiMethodologyName || activeMethodology.name;

      const payload = {
        id:
          targetType === 'member' && selectedRoutineSlotId === '__new__'
            ? ''
            : currentLoadedRoutine?.id || '',
        gym_id: gymId,
        is_general: targetType === 'general',
        member_id: targetType === 'general' ? null : selectedMemberId,
        member_name:
          targetType === 'general'
            ? 'General'
            : String(selectedMember?.nombre || selectedMember?.name || 'Socio').trim(),
        assigned_by_name: resolvedAssignee.name,
        coach_name: resolvedAssignee.name,
        assigned_by_role: resolvedAssignee.role,
        goal,
        methodology: resolvedMethodology,
        days_per_week: normalizedDaysConfig.length,
        maxRoutines: memberMaxRoutines,
        createNewSlot: isCreatingSlot,
        title:
          title.trim() ||
          (targetType === 'general'
            ? 'Rutina General del Gimnasio'
            : `${resolvedMethodology} · ${selectedMember?.nombre || 'Socio'}`),
        days_config: normalizedDaysConfig,
        exercises: flattenedExercises,
        notes: routineNotes.trim(),
      };

      const res = await onSaveMemberRoutine?.(payload, {
        resolveRequestIds:
          targetType === 'member' && resolveOpenRequests
            ? openRequestsForSelectedMember.map((r) => r.id)
            : [],
      });

      if (res === false || res?.ok === false) {
        setFeedback({
          ok: false,
          message: res?.message || 'Error guardando la rutina en la nube.',
        });
      } else {
        if (res?.routine?.id && targetType === 'member') {
          setSelectedRoutineSlotId(res.routine.id);
        }
        setAiDraftBanner('');
        setFeedback({
          ok: true,
          message:
            res?.message ||
            (targetType === 'general'
              ? 'Rutina General guardada correctamente.'
              : `Rutina de ${selectedMember?.nombre || selectedMemberId} guardada correctamente.`),
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        message: err?.message || 'Error guardando la rutina; verifica tu conexión.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const totalExercisesCount = days.reduce(
    (sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0),
    0
  );
  const nonEmptyDaysCount = days.filter(
    (d) => Array.isArray(d?.exercises) && d.exercises.length > 0
  ).length;

  const handleAnalyzeBuilderImport = () => {
    const raw = String(importRawText || '').trim();
    if (!raw) {
      setImportError('Pega primero la rutina en el recuadro.');
      return;
    }
    const parsed = parseRoutineText(raw, exerciseCatalog.all || []);
    const blocksList = Array.isArray(parsed?.blocks) ? parsed.blocks : [];
    const notesList = Array.isArray(parsed?.notes) ? parsed.notes : [];
    const allItemsList = Array.isArray(parsed?.allItems) ? parsed.allItems : [];

    if (allItemsList.length === 0) {
      setImportError('No detectamos ejercicios válidos. Escribe 1 ejercicio por línea.');
      return;
    }

    const hydratedBlocks = blocksList.map((blk) => ({
      ...blk,
      items: (blk.items || []).map((item) => ({
        ...item,
        included: true,
        showSwapExact: false,
        choiceMode:
          item.status === 'exact'
            ? 'catalog'
            : item.status === 'unknown'
            ? 'custom'
            : 'pending',
        selectedChoice:
          item.status === 'exact'
            ? item.matchedExercise
            : item.status === 'unknown'
            ? {
                name: item.rawName,
                muscle_group: 'General',
                equipment_type: 'Personalizado',
              }
            : null,
      })),
    }));

    setImportError('');
    setImportNotes(notesList);
    setImportBlocks(hydratedBlocks);
  };

  const updateBuilderImportRow = (lineId, patch) => {
    setImportBlocks((prev) =>
      Array.isArray(prev)
        ? prev.map((blk) => ({
            ...blk,
            items: (blk.items || []).map((r) => (r.lineId === lineId ? { ...r, ...patch } : r)),
          }))
        : prev
    );
  };

  const handleLoadImportedBlocksToPlan = () => {
    if (!Array.isArray(importBlocks) || importBlocks.length === 0) return;
    const mappedDays = importBlocks
      .map((blk, bIdx) => {
        const includedRows = (blk.items || []).filter((r) => r.included);
        if (includedRows.length === 0) return null;
        const exs = normalizeSupersetGroups(
          includedRows.map((row, eIdx) => {
            const ch =
              row.selectedChoice ||
              row.suggestions?.[0] || {
                name: row.rawName,
                muscle_group: 'General',
                equipment_type: 'Personalizado',
              };
            const isCustom = row.choiceMode === 'custom' || !ch?.id;
            const parsedRest =
              Number(row.restSeconds) >= 15 && Number(row.restSeconds) <= 600
                ? Math.round(Number(row.restSeconds))
                : 90;
            return {
              id: isCustom ? undefined : ch.id,
              uid: `IMP-${Date.now()}-${bIdx}-${eIdx}`,
              sourceType: isCustom ? 'calistenia' : 'machine',
              machineId: isCustom ? null : ch.id,
              category: ch.muscle_group || 'General',
              muscle_group: ch.muscle_group || 'General',
              equipment_type: ch.equipment_type || (isCustom ? 'Personalizado' : 'Máquina'),
              name: ch.name,
              series: String(Math.max(1, Math.min(12, Number(row.series) || 3))),
              reps: String(row.reps || '10').trim() || '10',
              rest: `${parsedRest}s`,
              rest_seconds: parsedRest,
              descansoSeg: parsedRest,
              ...(row.supersetGroup ? { supersetGroup: row.supersetGroup } : {}),
              ...(row.supersetId ? { supersetId: row.supersetId } : {}),
              notes: String(row.techNote || '').trim(),
              notas: String(row.techNote || '').trim(),
            };
          })
        );
        return {
          dayIndex: bIdx + 1,
          dayKey: '',
          label: `Día ${bIdx + 1}`,
          focus: blk.title && blk.title !== 'Rutina importada' ? blk.title : '',
          grupos: [],
          exercises: exs,
        };
      })
      .filter(Boolean);

    if (mappedDays.length === 0) return;

    const currentIsEmpty =
      days.length === 1 && (!days[0]?.exercises || days[0].exercises.length === 0);

    if (currentIsEmpty || mappedDays.length >= 2) {
      setDays(mappedDays);
      setActiveDayIdx(0);
    } else {
      const mergedDayExs = normalizeSupersetGroups([
        ...(activeDay.exercises || []),
        ...(mappedDays[0].exercises || []),
      ]);
      setDays((prev) =>
        prev.map((d, idx) =>
          idx === activeDayIdx
            ? {
                ...d,
                focus: d.focus || mappedDays[0].focus || '',
                exercises: mergedDayExs,
              }
            : d
        )
      );
    }

    if (importNotes.length > 0) {
      const extraNotes = importNotes.join('\n');
      setRoutineNotes((prev) => (prev.trim() ? `${prev.trim()}\n${extraNotes}` : extraNotes));
    }
    setImportRawText('');
    setImportBlocks(null);
    setImportNotes([]);
    setImportError('');
    setBuilderTab('plan');
    setFeedback({
      ok: true,
      message: `${mappedDays.length} ${mappedDays.length === 1 ? 'día cargado' : 'días cargados'} en Plan semanal ✓`,
    });
  };

  const cardShellCls = isLight
    ? 'rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs'
    : 'rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-4 shadow-xl';
  const subBoxCls = isLight
    ? 'rounded-2xl border border-zinc-200 bg-slate-50/80'
    : 'rounded-2xl border border-white/10 bg-white/[0.02]';
  const darkInsetCls = isLight
    ? 'rounded-2xl border border-zinc-200 bg-slate-50'
    : 'rounded-2xl border border-white/10 bg-black/40';
  const fieldInputCls = isLight
    ? 'border border-zinc-300 bg-white text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none'
    : 'border border-white/12 bg-black/50 text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none';
  const labelCapCls = isLight
    ? 'block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1'
    : 'block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1';
  const inactiveChipCls = isLight
    ? 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:text-white';
  const activeHighContrastCls = isLight
    ? 'border-zinc-900 bg-zinc-900 text-white font-black'
    : 'border-white bg-white text-black font-black';
  const mutedTextCls = isLight ? 'text-zinc-500' : 'text-zinc-400';
  const headingTextCls = isLight ? 'text-zinc-950' : 'text-white';

  return (
    <div className={isLight ? 'space-y-4 text-zinc-900' : 'space-y-4 text-zinc-100'}>
      {!isLight && (
        <CoachWarmupBanner
          coachName={resolvedAssignee.role === 'Coach' ? resolvedAssignee.name : ''}
        />
      )}

      {/* Tarjeta superior: Destino, Socio, Meta y Nombre */}
      <section className={cardShellCls}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className={`text-base sm:text-lg font-black flex items-center gap-2 ${headingTextCls}`}>
              <Dumbbell className="h-5 w-5 text-[#E10600] shrink-0" />
              <span className="truncate">Constructor de Rutinas</span>
            </h2>
            <p className={`text-[11px] ${mutedTextCls}`}>
              Arma desde catálogo, importa texto de WhatsApp o usa el Copiloto IA.
            </p>
          </div>
          <span
            className={`rounded-xl border px-2.5 py-1 font-mono text-[11px] font-bold shrink-0 ${
              isLight
                ? 'border-zinc-200 bg-slate-50 text-zinc-700'
                : 'border-white/10 bg-white/[0.04] text-zinc-300'
            }`}
          >
            {totalExercisesCount} ej. · {nonEmptyDaysCount}d
          </span>
        </div>

        {/* Switch Destino: Socio Específico vs Rutina General */}
        <div
          className={`grid grid-cols-2 gap-1.5 rounded-2xl border p-1 ${
            isLight ? 'border-zinc-200 bg-slate-100' : 'border-white/10 bg-black/40'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setTargetType('member');
              if (isLight && !selectedMemberId && members?.[0]?.id) {
                setSelectedMemberId(members[0].id);
              }
            }}
            className={`rounded-xl py-2.5 px-3 text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              targetType === 'member'
                ? 'bg-[#E10600] text-white shadow-sm'
                : isLight
                ? 'text-zinc-600 hover:text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isLight && selectedMember
                ? `Socio: ${selectedMember.nombre || selectedMember.name}`
                : 'Socio específico'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTargetType('general')}
            className={`rounded-xl py-2.5 px-3 text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
              targetType === 'general'
                ? 'bg-[#E10600] text-white shadow-sm'
                : isLight
                ? 'text-zinc-600 hover:text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span>General del gym</span>
          </button>
        </div>

        {/* Selector de Socio (oculto en Admin embebido porque ya viene sincronizado desde arriba) */}
        {targetType === 'member' && (
          isLight ? (
            <div className={`${subBoxCls} px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2`}>
              <div className="text-xs font-bold text-zinc-700">
                {selectedMember ? (
                  <>
                    Editando rutina para{' '}
                    <span className="font-black text-zinc-950">
                      {selectedMember.nombre || selectedMember.name}
                    </span>
                  </>
                ) : (
                  <span className="text-zinc-500">
                    Selecciona un socio en la barra superior o usa &ldquo;General del gym&rdquo;.
                  </span>
                )}
              </div>
              {selectedMember && (memberMaxRoutines > 1 || existingMemberRoutines.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-zinc-500">
                    Slots ({existingMemberRoutines.length}/{memberMaxRoutines}):
                  </span>
                  {existingMemberRoutines.map((r, rIdx) => (
                    <button
                      key={r.id || rIdx}
                      type="button"
                      onClick={() => setSelectedRoutineSlotId(r.id)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        selectedRoutineSlotId === r.id
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      #{rIdx + 1}: {r.title || r.methodology || 'Rutina'}
                    </button>
                  ))}
                  {existingMemberRoutines.length < memberMaxRoutines && (
                    <button
                      type="button"
                      onClick={() => setSelectedRoutineSlotId('__new__')}
                      className={`rounded-lg border border-dashed px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        selectedRoutineSlotId === '__new__'
                          ? 'border-[#E10600] bg-red-50 text-[#E10600]'
                          : 'border-zinc-300 text-zinc-700 hover:border-zinc-500'
                      }`}
                    >
                      + Nuevo slot
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Buscar alumno por nombre o teléfono..."
                  className="w-full rounded-xl border border-white/10 bg-black/50 pl-9 pr-3 py-2 text-xs font-semibold text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {filteredMembers.length === 0 ? (
                  <span className="text-xs text-zinc-500">Sin socios que coincidan.</span>
                ) : (
                  filteredMembers.map((m) => {
                    const isSel = m.id === selectedMemberId;
                    const hasCustom = (memberRoutines || []).some(
                      (r) => !r?.is_general && String(r?.member_id || '') === String(m.id)
                    );
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMemberId(m.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isSel
                            ? 'border-white bg-white text-black font-black'
                            : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span>{m.nombre || m.name}</span>
                        {hasCustom && (
                          <span
                            className={`rounded px-1 text-[9px] font-black ${
                              isSel ? 'bg-black/15 text-black' : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            Personal
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {selectedMember && (memberMaxRoutines > 1 || existingMemberRoutines.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                  <span className="text-[11px] font-bold text-zinc-400">
                    Slots ({existingMemberRoutines.length}/{memberMaxRoutines}):
                  </span>
                  {existingMemberRoutines.map((r, rIdx) => (
                    <button
                      key={r.id || rIdx}
                      type="button"
                      onClick={() => setSelectedRoutineSlotId(r.id)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        selectedRoutineSlotId === r.id
                          ? 'border-[var(--bh-accent,#ef4444)] bg-[var(--bh-accent,#ef4444)] text-white'
                          : 'border-white/10 bg-white/[0.04] text-zinc-300'
                      }`}
                    >
                      #{rIdx + 1}: {r.title || r.methodology || 'Rutina'}
                    </button>
                  ))}
                  {existingMemberRoutines.length < memberMaxRoutines && (
                    <button
                      type="button"
                      onClick={() => setSelectedRoutineSlotId('__new__')}
                      className={`rounded-lg border border-dashed px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        selectedRoutineSlotId === '__new__'
                          ? 'border-[var(--bh-accent,#ef4444)] bg-red-500/20 text-red-200'
                          : 'border-white/20 text-zinc-300'
                      }`}
                    >
                      + Nuevo slot
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        )}

        {/* Meta compacta: Nombre, Objetivo, Firma */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label className={labelCapCls}>Nombre del plan</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Push / Pull / Legs 5 días"
              className={`w-full rounded-xl px-3 py-2 text-xs font-semibold ${fieldInputCls}`}
            />
          </div>
          <div className="sm:col-span-4">
            <label className={labelCapCls}>Objetivo</label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className={`w-full rounded-xl px-3 py-2 text-xs font-bold ${fieldInputCls}`}
            >
              {GOALS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className={labelCapCls}>Coach</label>
            {isCoachPanel ? (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-black truncate ${
                  isLight
                    ? 'border-zinc-200 bg-slate-50 text-zinc-900'
                    : 'border-white/10 bg-white/[0.04] text-white'
                }`}
              >
                {resolvedAssignee.name}
              </div>
            ) : (
              <select
                value={assigneeChoice}
                onChange={(e) => setAssigneeChoice(e.target.value)}
                aria-label="Quién asigna la rutina"
                className={`w-full rounded-xl px-3 py-2 text-xs font-bold ${fieldInputCls}`}
              >
                {activeCoaches.map((c) => (
                  <option key={c.id} value={`coach:${c.id}`}>
                    {formatCoachOptionLabel(c.name)}
                  </option>
                ))}
                <option value="admin">Admin</option>
              </select>
            )}
          </div>
        </div>

        {/* Selector rápido de Plantillas del gym */}
        {generalTemplates.length > 0 && (
          <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 ${
              isLight ? 'border-zinc-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]'
            }`}
          >
            <label
              htmlFor="builder-load-general-template"
              className={`text-[11px] font-black uppercase tracking-wider shrink-0 ${
                isLight ? 'text-zinc-700' : 'text-zinc-300'
              }`}
            >
              Cargar plantilla del gym ({generalTemplates.length})
            </label>
            <select
              id="builder-load-general-template"
              value={selectedGeneralTemplateId}
              onChange={(e) => handleLoadGeneralTemplate(e.target.value)}
              className={`w-full sm:w-auto sm:min-w-[260px] rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${fieldInputCls}`}
            >
              <option value="">Selecciona una plantilla del gym...</option>
              {generalTemplates.map((tpl) => {
                const daysList = Array.isArray(tpl.days) ? tpl.days : [];
                const activeTplDaysCount =
                  daysList.filter((d) => Array.isArray(d?.exercises) && d.exercises.length > 0)
                    .length || daysList.length;
                const exCount = daysList.reduce(
                  (sum, d) => sum + (Array.isArray(d?.exercises) ? d.exercises.length : 0),
                  0
                );
                return (
                  <option key={tpl.id || tpl.title} value={String(tpl.id || '')}>
                    {tpl.title || tpl.methodology || 'Plantilla General'} · {activeTplDaysCount}d ({exCount} ej.)
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* Copiloto IA colapsado en botón limpio */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setAiExpanded((v) => !v)}
            className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-black transition cursor-pointer ${
              isLight
                ? 'border-zinc-200 bg-slate-50 hover:bg-slate-100 text-zinc-900'
                : 'border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-white'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#E10600]" />
              <span>✨ Generar borrador con IA</span>
              {aiMethodologyName && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isLight
                      ? 'bg-red-50 text-[#E10600] border border-red-200'
                      : 'bg-[rgba(var(--bh-accent-rgb,220,38,38),0.2)] text-red-200'
                  }`}
                >
                  {aiMethodologyName}
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                aiExpanded
                  ? `rotate-180 ${headingTextCls}`
                  : mutedTextCls
              }`}
            />
          </button>

          {aiExpanded && (
            <div className={`${darkInsetCls} p-3.5 space-y-3 animate-bh-pop`}>
              <p className={`text-[11px] ${mutedTextCls}`}>
                {targetType === 'member' && selectedMember
                  ? `Generará un borrador editable con perfil, lesiones e historial de ${selectedMember.nombre || selectedMember.name}.`
                  : 'Selecciona "Socio específico" arriba para generar un borrador con IA personalizado.'}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-3">
                  <label className={`block text-[10px] font-bold mb-1 ${mutedTextCls}`}>
                    Días / sem
                  </label>
                  <select
                    value={aiDaysPerWeek}
                    onChange={(e) => setAiDaysPerWeek(Number(e.target.value) || 4)}
                    disabled={isGeneratingAi}
                    className={`w-full rounded-xl px-2.5 py-2 text-xs font-bold ${fieldInputCls}`}
                  >
                    {[3, 4, 5, 6].map((dNum) => (
                      <option key={dNum} value={dNum}>
                        {dNum} días
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className={`block text-[10px] font-bold mb-1 ${mutedTextCls}`}>
                    Sesión
                  </label>
                  <select
                    value={aiSessionMinutes}
                    onChange={(e) => setAiSessionMinutes(Number(e.target.value) || 60)}
                    disabled={isGeneratingAi}
                    className={`w-full rounded-xl px-2.5 py-2 text-xs font-bold ${fieldInputCls}`}
                  >
                    {[45, 60, 75, 90].map((mins) => (
                      <option key={mins} value={mins}>
                        {mins} min
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-6">
                  <label className={`block text-[10px] font-bold mb-1 ${mutedTextCls}`}>
                    Indicaciones (opcional)
                  </label>
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    disabled={isGeneratingAi}
                    placeholder="Ej. Priorizar espalda y glúteo, evitar press militar"
                    className={`w-full rounded-xl px-3 py-2 text-xs font-semibold ${fieldInputCls}`}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={isGeneratingAi}
                onClick={handleGenerateAiDraft}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
              >
                {isGeneratingAi ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generando borrador con IA...</span>
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" />
                    <span>Generar borrador editable</span>
                  </>
                )}
              </button>

              {aiError && (
                <div
                  role="alert"
                  className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-start gap-2 ${
                    isLight
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-red-500/40 bg-red-500/15 text-red-200'
                  }`}
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}

              {aiDraftBanner && (
                <div
                  role="status"
                  className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-start gap-2 ${
                    isLight
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  <Check className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{aiDraftBanner}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 3 Pestañas claras: Catálogo | Pegar texto | Plan semanal */}
      <div
        className={`grid grid-cols-3 gap-1 rounded-2xl border p-1 ${
          isLight
            ? 'border-zinc-200 bg-white shadow-2xs'
            : 'border-white/10 bg-[#0e0f14]'
        }`}
      >
        {[
          { id: 'catalog', label: 'Catálogo' },
          { id: 'import', label: '📋 Pegar texto' },
          { id: 'plan', label: `Plan semanal (${totalExercisesCount})` },
        ].map((tb) => {
          const active = builderTab === tb.id;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setBuilderTab(tb.id)}
              className={`rounded-xl py-2.5 px-2 text-xs font-black transition truncate cursor-pointer ${
                active
                  ? isLight
                    ? 'bg-zinc-950 text-white shadow-sm'
                    : 'bg-white text-black shadow-sm'
                  : isLight
                  ? 'text-zinc-600 hover:text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tb.label}
            </button>
          );
        })}
      </div>

      {/* Contenido según pestaña */}
      <section className={cardShellCls}>
        {/* Selector compacto de día activo (visible en Catálogo y Plan semanal) */}
        {builderTab !== 'import' && (
          <div
            className={`flex flex-wrap items-center gap-1.5 pb-3 border-b ${
              isLight ? 'border-zinc-200' : 'border-white/10'
            }`}
          >
            {days.map((day, idx) => {
              const isCurrent = idx === activeDayIdx;
              const count = day.exercises?.length || 0;
              return (
                <div key={`${day.label}-${idx}`} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveDayIdx(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-black transition cursor-pointer ${
                      isCurrent
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : inactiveChipCls
                    }`}
                  >
                    {day.label} ({count})
                  </button>
                  {days.length > 1 && builderTab === 'plan' && (
                    <button
                      type="button"
                      title={`Quitar ${day.label}`}
                      onClick={() => {
                        if (
                          typeof window === 'undefined' ||
                          window.confirm(`¿Eliminar ${day.label} de este plan?`)
                        ) {
                          handleRemoveDay(idx);
                        }
                      }}
                      className={`ml-0.5 rounded-lg p-1 cursor-pointer ${
                        isLight
                          ? 'text-zinc-400 hover:text-[#E10600]'
                          : 'text-zinc-500 hover:text-red-400'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleAddDay}
              className={`inline-flex items-center gap-1 rounded-xl border border-dashed px-3 py-1.5 text-xs font-bold cursor-pointer ${
                isLight
                  ? 'border-zinc-300 bg-slate-50 text-zinc-700 hover:border-[#E10600] hover:text-[#E10600]'
                  : 'border-white/20 bg-white/[0.03] text-zinc-300 hover:text-white'
              }`}
            >
              <Plus className="h-3.5 w-3.5" /> Día
            </button>
          </div>
        )}

        {builderTab === 'catalog' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className={`h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedTextCls}`} />
              <input
                type="text"
                value={exerciseSearch}
                onChange={(e) => setExerciseSearch(e.target.value)}
                placeholder={`Buscar ejercicio para agregar a ${activeDay.label}...`}
                className={`w-full rounded-2xl pl-9 pr-3 py-2.5 text-xs font-semibold ${fieldInputCls}`}
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['Todos', ...EXERCISE_GROUPS].map((cat) => {
                const active = selectedCategory === cat;
                const isCal = cat === EXERCISE_GROUP_CALISTHENICS;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`shrink-0 inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      active ? activeHighContrastCls : inactiveChipCls
                    }`}
                  >
                    {isCal && <Flame className="h-3 w-3" />}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['Todos', ...EXERCISE_MUSCLE_GROUPS].map((mg) => {
                const active = selectedMuscleFilter === mg;
                return (
                  <button
                    key={`builder-mg-${mg}`}
                    type="button"
                    onClick={() => setSelectedMuscleFilter(mg)}
                    className={`shrink-0 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                      active
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : inactiveChipCls
                    }`}
                  >
                    {mg}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {['Todos', ...EXERCISE_EQUIPMENT_TYPES].map((eq) => {
                const active = selectedEquipmentFilter === eq;
                return (
                  <button
                    key={`builder-eq-${eq}`}
                    type="button"
                    onClick={() => setSelectedEquipmentFilter(eq)}
                    className={`shrink-0 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-400 text-black font-black'
                        : inactiveChipCls
                    }`}
                  >
                    {eq}
                  </button>
                );
              })}
            </div>

            {visibleCatalogItems.length === 0 ? (
              <div
                className={`rounded-2xl border border-dashed p-6 text-center text-xs ${
                  isLight
                    ? 'border-zinc-300 bg-slate-50 text-zinc-500'
                    : 'border-white/15 bg-white/[0.02] text-zinc-400'
                }`}
              >
                Sin ejercicios con esos filtros.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-0.5">
                {visibleCatalogItems.map((item) => {
                  const flashKey = String(item.key || item.name || '');
                  const justAdded = catalogAddedFlashUid === flashKey;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleAddCatalogItem(item)}
                      className={`text-left rounded-2xl border p-3 flex items-center justify-between gap-2.5 transition cursor-pointer active:scale-[0.98] ${
                        isLight
                          ? 'border-zinc-200 bg-slate-50/70 hover:bg-slate-100 hover:border-zinc-300'
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className={`text-xs font-extrabold truncate ${headingTextCls}`}>
                          {item.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold text-[#E10600]">
                            {item.muscle_group || item.muscle || item.category}
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold truncate max-w-[155px] ${
                              isLight
                                ? 'border-zinc-200 bg-white text-zinc-600'
                                : 'border-white/10 bg-black/40 text-zinc-400'
                            }`}
                          >
                            {item.machine_name || item.equipment_type || item.category}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-xl text-xs font-black transition ${
                          justAdded
                            ? 'bg-emerald-500 text-black'
                            : isLight
                            ? 'bg-zinc-200 text-zinc-800'
                            : 'bg-white/10 text-white'
                        }`}
                      >
                        {justAdded ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {totalExercisesCount > 0 && (
              <button
                type="button"
                onClick={() => setBuilderTab('plan')}
                className={`w-full rounded-2xl border py-2.5 text-xs font-black transition cursor-pointer ${
                  isLight
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                Revisar Plan semanal ({totalExercisesCount} ejercicios) →
              </button>
            )}
          </div>
        )}

        {builderTab === 'import' && (
          <div className="space-y-3">
            {!importBlocks ? (
              <>
                <div className={`${subBoxCls} p-3.5 space-y-1`}>
                  <div className={`text-xs font-black ${headingTextCls}`}>
                    Pegar rutina de WhatsApp o Notas
                  </div>
                  <p className={`text-[11px] leading-relaxed ${mutedTextCls}`}>
                    Soporta múltiples días juntos, notas técnicas automáticas y biseries (vs / 🆚 / +).
                  </p>
                </div>

                <textarea
                  rows={8}
                  value={importRawText}
                  onChange={(e) => {
                    setImportRawText(e.target.value);
                    if (importError) setImportError('');
                  }}
                  placeholder={`Ejemplo:\nCuádriceps y Aductor\n1.- Sentadilla Smith 4x10\n2.- Extensión de cuádriceps vs Aductor en máquina 4x12\nHombro y Brazos\n1.- Elevaciones laterales con mancuerna 🆚 Press militar con mancuerna 4x15`}
                  className={`w-full rounded-2xl px-3.5 py-3 text-xs resize-none leading-relaxed ${fieldInputCls}`}
                />

                {importError && (
                  <div
                    role="alert"
                    className={`rounded-2xl border px-3.5 py-2 text-xs font-bold ${
                      isLight
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    ⚠️ {importError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAnalyzeBuilderImport}
                  className="w-full rounded-2xl bg-[#E10600] py-3 px-4 text-xs font-black text-white inline-flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>Analizar rutina</span>
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setImportBlocks(null);
                      setImportNotes([]);
                      setImportError('');
                    }}
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                      isLight
                        ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-slate-50'
                        : 'border-white/15 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
                    }`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Editar texto</span>
                  </button>
                  <span className={`text-[11px] font-bold ${mutedTextCls}`}>
                    {importBlocks.length} {importBlocks.length === 1 ? 'bloque' : 'días detectados'}
                  </span>
                </div>

                {importNotes.length > 0 && (
                  <div
                    className={`rounded-2xl border p-3 space-y-1 ${
                      isLight
                        ? 'border-amber-200 bg-amber-50'
                        : 'border-amber-400/25 bg-amber-500/[0.07]'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-black ${
                        isLight ? 'text-amber-800' : 'text-amber-200'
                      }`}
                    >
                      📝 Notas del coach ({importNotes.length})
                    </div>
                    <ul
                      className={`space-y-0.5 text-[11px] ${
                        isLight ? 'text-zinc-700' : 'text-zinc-200'
                      }`}
                    >
                      {importNotes.map((n, nIdx) => (
                        <li key={`bld-note-${nIdx}`}>• {n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {importBlocks.map((blk, bIdx) => {
                  const blkGroups = [];
                  (blk.items || []).forEach((row) => {
                    const prevGrp = blkGroups[blkGroups.length - 1];
                    if (
                      row.supersetId &&
                      prevGrp &&
                      prevGrp.supersetId &&
                      prevGrp.supersetId === row.supersetId
                    ) {
                      prevGrp.items.push(row);
                    } else {
                      blkGroups.push({
                        supersetId: row.supersetId || null,
                        items: [row],
                      });
                    }
                  });

                  const renderRow = (row) => {
                    const isExact = row.status === 'exact';
                    const isAmb = row.status === 'ambiguous';
                    return (
                      <div
                        key={row.lineId}
                        className={`rounded-2xl border p-3 space-y-2 ${
                          !row.included
                            ? isLight
                              ? 'border-zinc-200 bg-slate-50 opacity-55'
                              : 'border-white/5 bg-white/[0.01] opacity-55'
                            : isExact
                            ? isLight
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : 'border-emerald-500/35 bg-emerald-500/[0.06]'
                            : isAmb
                            ? isLight
                              ? 'border-amber-200 bg-amber-50/80'
                              : 'border-amber-500/40 bg-amber-500/[0.07]'
                            : isLight
                            ? 'border-sky-200 bg-sky-50/70'
                            : 'border-sky-400/30 bg-sky-500/[0.06]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(row.included)}
                              onChange={(e) =>
                                updateBuilderImportRow(row.lineId, { included: e.target.checked })
                              }
                              className="mt-1 h-4 w-4 rounded accent-[#E10600]"
                            />
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {row.groupLabel && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-black ${
                                      isLight ? 'bg-zinc-900 text-white' : 'bg-white text-black'
                                    }`}
                                  >
                                    {row.groupLabel}
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] font-black uppercase ${
                                    isLight ? 'text-zinc-600' : 'text-zinc-300'
                                  }`}
                                >
                                  {isExact
                                    ? '✓ Exacto'
                                    : isAmb
                                    ? '⚠ Varias opciones'
                                    : '✨ Nuevo'}
                                </span>
                                {row.techNote && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                                      isLight
                                        ? 'border-purple-200 bg-purple-50 text-purple-800'
                                        : 'border-purple-400/35 bg-purple-500/15 text-purple-200'
                                    }`}
                                  >
                                    📝 {row.techNote}
                                  </span>
                                )}
                              </div>
                              <div className={`text-xs font-black ${headingTextCls}`}>
                                {row.choiceMode === 'custom'
                                  ? `${row.rawName} (Personalizado)`
                                  : row.selectedChoice?.name || row.rawName}
                              </div>
                            </div>
                          </label>
                          <div className={`flex items-center gap-1 shrink-0 font-mono text-xs ${headingTextCls}`}>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={row.series}
                              onChange={(e) =>
                                updateBuilderImportRow(row.lineId, {
                                  series: Math.max(1, Math.min(12, Number(e.target.value) || 3)),
                                })
                              }
                              className={`w-10 rounded-lg py-1 text-center font-bold ${fieldInputCls}`}
                            />
                            <span className={mutedTextCls}>×</span>
                            <input
                              type="text"
                              value={row.reps}
                              onChange={(e) =>
                                updateBuilderImportRow(row.lineId, { reps: e.target.value })
                              }
                              className={`w-14 rounded-lg py-1 text-center font-bold ${fieldInputCls}`}
                            />
                          </div>
                        </div>

                        {(isAmb || row.status === 'unknown') && (row.suggestions || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pl-6">
                            {row.suggestions.map((sug, sIdx) => (
                              <button
                                key={`${row.lineId}-bs-${sIdx}`}
                                type="button"
                                onClick={() =>
                                  updateBuilderImportRow(row.lineId, {
                                    choiceMode: 'catalog',
                                    selectedChoice: sug,
                                  })
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${
                                  row.choiceMode === 'catalog' &&
                                  row.selectedChoice?.name === sug.name
                                    ? activeHighContrastCls
                                    : inactiveChipCls
                                }`}
                              >
                                {sug.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  };

                  return (
                    <div key={blk.id || bIdx} className={`${darkInsetCls} p-3 space-y-2.5`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-black ${headingTextCls}`}>
                          Día {bIdx + 1}: {blk.title}
                        </span>
                        <span className={`text-[10px] font-bold ${mutedTextCls}`}>
                          {blk.items?.length || 0} ej.
                        </span>
                      </div>

                      <div className="space-y-2">
                        {blkGroups.map((grp, gIdx) =>
                          grp.supersetId && grp.items.length >= 2 ? (
                            <div
                              key={`bld-ss-${grp.supersetId}-${gIdx}`}
                              className={`rounded-2xl border border-l-4 border-l-[#E10600] p-2 space-y-2 ${
                                isLight ? 'border-red-200 bg-red-50/40' : 'border-white/10 bg-white/[0.02]'
                              }`}
                            >
                              <div
                                className={`text-[10px] font-black uppercase tracking-wider px-1 ${
                                  isLight ? 'text-[#E10600]' : 'text-white'
                                }`}
                              >
                                ⚡ {grp.items.length >= 3 ? 'TRISERIE' : 'BISERIE'} · A + B
                              </div>
                              {grp.items.map(renderRow)}
                            </div>
                          ) : (
                            grp.items.map(renderRow)
                          )
                        )}
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={handleLoadImportedBlocksToPlan}
                  className="w-full rounded-2xl bg-emerald-500 py-3 px-4 text-xs font-black text-black hover:brightness-110 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  <span>Cargar al Plan semanal</span>
                </button>
              </div>
            )}
          </div>
        )}

        {builderTab === 'plan' && (
          <div className="space-y-4">
            {/* Enfoque del día + Dictado por voz */}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={activeDay.focus || ''}
                onChange={(e) =>
                  setDays((prev) =>
                    prev.map((d, idx) => (idx === activeDayIdx ? { ...d, focus: e.target.value } : d))
                  )
                }
                placeholder={`Enfoque ${activeDay.label} (ej. Pecho y Tríceps)`}
                className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold ${fieldInputCls}`}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleToggleVoiceDictation}
                  className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition cursor-pointer ${
                    isListeningVoice
                      ? 'bg-red-600 text-white animate-pulse'
                      : isLight
                      ? 'border border-zinc-200 bg-white text-zinc-800 hover:bg-slate-50'
                      : 'border border-white/15 bg-white/[0.06] text-white hover:bg-white/[0.12]'
                  }`}
                >
                  {isListeningVoice ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" />
                      <span>Detener</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-[#E10600]" />
                      <span>Dictar</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualVoiceBox((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                    isLight
                      ? 'border-zinc-200 bg-white text-zinc-700 hover:text-zinc-950 hover:bg-slate-50'
                      : 'border-white/15 bg-white/[0.05] text-zinc-200 hover:text-white'
                  }`}
                >
                  <Wand2 className="h-3.5 w-3.5 text-[#E10600]" />
                  <span>Rápido</span>
                </button>
              </div>
            </div>

            {(voiceStatus || voiceTranscript || showManualVoiceBox) && (
              <div className={`${darkInsetCls} p-3 space-y-2`}>
                {voiceStatus && (
                  <div
                    className={`text-xs font-semibold flex items-center gap-2 ${
                      isLight ? 'text-zinc-700' : 'text-zinc-200'
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5 text-[#E10600] shrink-0" />
                    <span>{voiceStatus}</span>
                  </div>
                )}
                {(showManualVoiceBox || voiceTranscript) && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={voiceTranscript}
                      onChange={(e) => setVoiceTranscript(e.target.value)}
                      placeholder="Ej: Press inclinado con mancuernas 4 de 10, fondos 3 de 12"
                      className={`flex-1 rounded-xl px-3 py-2 text-xs ${fieldInputCls}`}
                    />
                    <button
                      type="button"
                      onClick={() => appendParsedVoiceExercises(voiceTranscript)}
                      className="rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-black text-white cursor-pointer"
                    >
                      + Convertir
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Metodologías base opcionales (tira horizontal limpia) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className={`text-[10px] font-black uppercase tracking-wider shrink-0 mr-1 ${mutedTextCls}`}>
                Base:
              </span>
              {ROUTINE_METHODOLOGIES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyMethodologyTemplate(tpl)}
                  className={`shrink-0 rounded-xl border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    methodologyId === tpl.id ? activeHighContrastCls : inactiveChipCls
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>

            {/* Lista de ejercicios con soporte visual de biseries */}
            {!activeDay.exercises || activeDay.exercises.length === 0 ? (
              <div
                className={`rounded-2xl border border-dashed p-6 text-center space-y-2.5 ${
                  isLight
                    ? 'border-zinc-300 bg-slate-50'
                    : 'border-white/15 bg-white/[0.02]'
                }`}
              >
                <p className={`text-xs ${mutedTextCls}`}>
                  {activeDay.label} aún no tiene ejercicios.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBuilderTab('catalog')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-black cursor-pointer ${
                      isLight ? 'bg-zinc-950 text-white' : 'bg-white text-black'
                    }`}
                  >
                    + Ir al Catálogo
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderTab('import')}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                      isLight
                        ? 'border-zinc-300 bg-white text-zinc-800 hover:bg-slate-100'
                        : 'border-white/15 bg-white/[0.05] text-white'
                    }`}
                  >
                    📋 Pegar texto
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const dayExList = Array.isArray(activeDay?.exercises) ? activeDay.exercises : [];
                const daySsMeta = resolveSupersetSequenceMeta(dayExList) || {};
                const daySsMetaList = Array.isArray(daySsMeta)
                  ? daySsMeta
                  : Object.values(daySsMeta);
                const units = [];
                dayExList.forEach((ex, exIdx) => {
                  const ss = daySsMeta[exIdx] || null;
                  const prevU = units[units.length - 1];
                  if (ss && prevU && prevU.supersetGroup && prevU.supersetGroup === ss.group) {
                    prevU.items.push({ ex, exIdx, ss });
                  } else {
                    units.push({
                      supersetGroup: ss ? ss.group : null,
                      supersetLabel: ss ? ss.label : null,
                      items: [{ ex, exIdx, ss }],
                    });
                  }
                });

                const renderDayExCard = (ex, exIdx, ss) => {
                  const nextEx = exIdx < dayExList.length - 1 ? dayExList[exIdx + 1] : null;
                  const isLinkedWithNext = Boolean(
                    ex?.supersetGroup &&
                      nextEx?.supersetGroup &&
                      String(ex.supersetGroup) === String(nextEx.supersetGroup)
                  );
                  const currentIsCompound = /\s+VS\s+/i.test(String(ex?.name || ''));
                  const nextIsCompound = /\s+VS\s+/i.test(String(nextEx?.name || ''));
                  const currentGroupCount = ss
                    ? daySsMetaList.filter((m) => m && m.group === ss.group).length
                    : 1;
                  const canOfferLinkNext =
                    isLinkedWithNext ||
                    (!currentIsCompound && !nextIsCompound && currentGroupCount < 3);

                  return (
                    <div key={ex.uid} className="space-y-1.5">
                      <div
                        className={`rounded-2xl border p-3.5 space-y-3 ${
                          isLight
                            ? 'border-zinc-200 bg-white shadow-2xs'
                            : 'border-white/10 bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span
                              className={`h-7 w-7 rounded-xl font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                                ss
                                  ? isLight
                                    ? 'bg-red-50 text-[#E10600] border border-red-200'
                                    : 'bg-white/10 text-white'
                                  : isLight
                                  ? 'bg-slate-100 text-zinc-800 border border-zinc-200'
                                  : 'bg-white/10 text-white'
                              }`}
                            >
                              {ss
                                ? ss.position === 1
                                  ? 'A'
                                  : ss.position === 2
                                  ? 'B'
                                  : 'C'
                                : exIdx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <input
                                type="text"
                                value={ex.name}
                                onChange={(e) => handleUpdateExercise(ex.uid, { name: e.target.value })}
                                className={`w-full rounded-lg border border-transparent px-1.5 py-0.5 text-sm font-black focus:outline-none ${
                                  isLight
                                    ? 'bg-transparent text-zinc-950 focus:border-zinc-300 focus:bg-slate-50'
                                    : 'bg-transparent text-white focus:border-white/25 focus:bg-black/40'
                                }`}
                              />
                              <div className={`text-[10px] px-1.5 ${mutedTextCls}`}>
                                {ex.muscle_group || ex.category || 'General'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={exIdx === 0}
                              onClick={() =>
                                setDays((prev) =>
                                  prev.map((d, idx) => {
                                    if (idx !== activeDayIdx || exIdx === 0) return d;
                                    const copy = [...(d.exercises || [])];
                                    [copy[exIdx - 1], copy[exIdx]] = [copy[exIdx], copy[exIdx - 1]];
                                    return { ...d, exercises: normalizeSupersetGroups(copy) };
                                  })
                                )
                              }
                              className={`h-8 w-8 rounded-xl border flex items-center justify-center disabled:opacity-30 cursor-pointer ${
                                isLight
                                  ? 'border-zinc-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-zinc-950'
                                  : 'border-white/10 bg-black/40 text-zinc-300'
                              }`}
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={exIdx === dayExList.length - 1}
                              onClick={() =>
                                setDays((prev) =>
                                  prev.map((d, idx) => {
                                    if (idx !== activeDayIdx || exIdx >= (d.exercises?.length || 1) - 1) {
                                      return d;
                                    }
                                    const copy = [...(d.exercises || [])];
                                    [copy[exIdx + 1], copy[exIdx]] = [copy[exIdx], copy[exIdx + 1]];
                                    return { ...d, exercises: normalizeSupersetGroups(copy) };
                                  })
                                )
                              }
                              className={`h-8 w-8 rounded-xl border flex items-center justify-center disabled:opacity-30 cursor-pointer ${
                                isLight
                                  ? 'border-zinc-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-zinc-950'
                                  : 'border-white/10 bg-black/40 text-zinc-300'
                              }`}
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveExercise(ex.uid)}
                              aria-label="Quitar ejercicio"
                              className={`h-8 w-8 rounded-xl border flex items-center justify-center cursor-pointer ${
                                isLight
                                  ? 'border-red-200 bg-red-50 text-[#E10600] hover:bg-red-100'
                                  : 'border-red-500/30 bg-red-500/15 text-red-300 hover:bg-red-500/25'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Filas limpias y táctiles (sin columnas apretadas) */}
                        <div
                          className={`space-y-2 pt-2 border-t ${
                            isLight ? 'border-zinc-100' : 'border-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`text-[11px] font-bold uppercase ${mutedTextCls}`}>
                              Series
                            </span>
                            <div className="flex items-center gap-1.5">
                              {SERIES_QUICK_OPTIONS.map((sVal) => (
                                <button
                                  key={sVal}
                                  type="button"
                                  onClick={() => handleUpdateExercise(ex.uid, { series: sVal })}
                                  className={`rounded-xl border px-3 py-1.5 font-mono text-xs font-black cursor-pointer ${
                                    String(ex.series) === sVal
                                      ? activeHighContrastCls
                                      : isLight
                                      ? 'border-zinc-200 bg-slate-50 text-zinc-800 hover:border-zinc-400'
                                      : 'border-white/10 bg-black/40 text-zinc-200'
                                  }`}
                                >
                                  {sVal}
                                </button>
                              ))}
                              <input
                                type="text"
                                aria-label="Series personalizadas"
                                value={ex.series}
                                onChange={(e) => handleUpdateExercise(ex.uid, { series: e.target.value })}
                                className={`w-12 rounded-xl py-1.5 text-center font-mono text-xs font-bold ${fieldInputCls}`}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`text-[11px] font-bold uppercase ${mutedTextCls}`}>
                              Reps
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {REPS_QUICK_OPTIONS.map((rVal) => (
                                <button
                                  key={rVal}
                                  type="button"
                                  onClick={() => handleUpdateExercise(ex.uid, { reps: rVal })}
                                  className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                                    String(ex.reps) === rVal
                                      ? activeHighContrastCls
                                      : isLight
                                      ? 'border-zinc-200 bg-slate-50 text-zinc-800 hover:border-zinc-400'
                                      : 'border-white/10 bg-black/40 text-zinc-200'
                                  }`}
                                >
                                  {rVal}
                                </button>
                              ))}
                              <input
                                type="text"
                                aria-label="Repeticiones personalizadas"
                                value={ex.reps}
                                onChange={(e) => handleUpdateExercise(ex.uid, { reps: e.target.value })}
                                className={`w-16 rounded-xl py-1.5 text-center font-mono text-xs font-bold ${fieldInputCls}`}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`text-[11px] font-bold uppercase ${mutedTextCls}`}>
                              Descanso
                            </span>
                            <div className="flex items-center gap-1.5">
                              {REST_QUICK_OPTIONS.map((restVal) => (
                                <button
                                  key={restVal}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateExercise(ex.uid, {
                                      rest: restVal,
                                      rest_seconds: parseInt(restVal, 10) || 60,
                                      descansoSeg: parseInt(restVal, 10) || 60,
                                    })
                                  }
                                  className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold cursor-pointer ${
                                    String(ex.rest || '60s') === restVal
                                      ? activeHighContrastCls
                                      : isLight
                                      ? 'border-zinc-200 bg-slate-50 text-zinc-800 hover:border-zinc-400'
                                      : 'border-white/10 bg-black/40 text-zinc-200'
                                  }`}
                                >
                                  {restVal}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                              <span className={`text-[11px] font-bold uppercase shrink-0 ${mutedTextCls}`}>
                                Tempo
                              </span>
                              <input
                                type="text"
                                value={ex.tempo || ''}
                                maxLength={32}
                                onChange={(e) =>
                                  handleUpdateExercise(ex.uid, { tempo: e.target.value })
                                }
                                placeholder="ej. 3-1-1-0 (opcional)"
                                className={`flex-1 min-w-0 rounded-xl px-2.5 py-1.5 font-mono text-xs ${fieldInputCls}`}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateExercise(ex.uid, {
                                  dropset: !Boolean(ex.dropset || ex.drop_set),
                                })
                              }
                              className={`rounded-xl border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider transition cursor-pointer shrink-0 ${
                                ex.dropset || ex.drop_set
                                  ? isLight
                                    ? 'border-amber-400 bg-amber-100 text-amber-900'
                                    : 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                  : isLight
                                  ? 'border-zinc-200 bg-slate-50 text-zinc-600 hover:text-zinc-950'
                                  : 'border-white/10 bg-black/40 text-zinc-400 hover:text-white'
                              }`}
                            >
                              ⚡ Dropset {ex.dropset || ex.drop_set ? 'ON' : ''}
                            </button>
                          </div>

                          <input
                            type="text"
                            value={ex.notes || ''}
                            onChange={(e) =>
                              handleUpdateExercise(ex.uid, {
                                notes: e.target.value,
                                notas: e.target.value,
                              })
                            }
                            placeholder="Nota técnica opcional (ej. 2 pesos 8 y 8, drop set...)"
                            className={`w-full rounded-xl px-3 py-2 text-xs ${fieldInputCls}`}
                          />
                        </div>
                      </div>

                      {exIdx < dayExList.length - 1 && canOfferLinkNext && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              setDays((prev) =>
                                prev.map((d, idx) =>
                                  idx === activeDayIdx
                                    ? {
                                        ...d,
                                        exercises: toggleLinkNextSuperset(d.exercises || [], exIdx),
                                      }
                                    : d
                                )
                              )
                            }
                            className={`rounded-full border px-3 py-1 text-[10px] font-bold transition cursor-pointer ${
                              isLinkedWithNext
                                ? isLight
                                  ? 'border-[#E10600] bg-red-50 text-[#E10600]'
                                  : 'border-[var(--bh-accent,#ef4444)] bg-[rgba(var(--bh-accent-rgb,220,38,38),0.2)] text-white'
                                : isLight
                                ? 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-950'
                                : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {isLinkedWithNext
                              ? `Separar ${ss?.label === 'TRISERIE' ? 'triserie' : 'biserie'} ${ss?.group}`
                              : '🔗 Biserie con el siguiente'}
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
                          key={`day-ss-${u.supersetGroup}-${uIdx}`}
                          className={`rounded-3xl border border-l-4 border-l-[#E10600] p-2.5 space-y-2 ${
                            isLight ? 'border-red-200 bg-red-50/35' : 'border-white/10 bg-white/[0.02]'
                          }`}
                        >
                          <div
                            className={`text-[10px] font-black uppercase tracking-wider px-1 ${
                              isLight ? 'text-[#E10600]' : 'text-white'
                            }`}
                          >
                            ⚡ {u.supersetLabel || 'BISERIE'} ·{' '}
                            {u.items.map((_, pI) => (pI === 0 ? 'A' : pI === 1 ? 'B' : 'C')).join(' + ')}
                          </div>
                          {u.items.map(({ ex, exIdx, ss }) => renderDayExCard(ex, exIdx, ss))}
                        </div>
                      ) : (
                        u.items.map(({ ex, exIdx, ss }) => renderDayExCard(ex, exIdx, ss))
                      )
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Notas generales del plan + Solicitud abierta + Botón Guardar */}
        <div className={`space-y-3 pt-3 border-t ${isLight ? 'border-zinc-200' : 'border-white/10'}`}>
          <div className="space-y-1">
            <label className={labelCapCls}>Notas generales del plan</label>
            <textarea
              rows={2}
              value={routineNotes}
              onChange={(e) => setRoutineNotes(e.target.value)}
              placeholder="Indicaciones generales de progresión, RIR o cuidados..."
              className={`w-full rounded-xl px-3 py-2 text-xs resize-y ${fieldInputCls}`}
            />
          </div>

          {openRequestsForSelectedMember.length > 0 && (
            <label
              className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs font-bold cursor-pointer ${
                isLight
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-amber-400/35 bg-amber-500/10 text-amber-200'
              }`}
            >
              <input
                type="checkbox"
                checked={resolveOpenRequests}
                onChange={(e) => setResolveOpenRequests(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E10600]"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <BellRing className="h-3.5 w-3.5 shrink-0" />
                  <span>Marcar solicitud abierta del socio como &ldquo;Atendida&rdquo;</span>
                </div>
                <div
                  className={`text-[11px] font-normal mt-0.5 ${
                    isLight ? 'text-amber-700' : 'text-amber-100/80'
                  }`}
                >
                  {openRequestsForSelectedMember
                    .map((r) => r.request_type || r.requestType || 'Solicitud al coach')
                    .join(' · ')}
                </div>
              </div>
            </label>
          )}

          {feedback && (
            <div
              role={feedback.ok ? 'status' : 'alert'}
              className={`rounded-2xl border px-4 py-2.5 text-xs font-bold flex items-center gap-2 ${
                feedback.ok
                  ? isLight
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : isLight
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-red-500/40 bg-red-500/15 text-red-200'
              }`}
            >
              {feedback.ok && <Check className="h-4 w-4 shrink-0" />}
              <span>{feedback.message}</span>
            </div>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E10600] px-5 py-3.5 text-sm font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-lg transition"
          >
            <Check className="h-4 w-4" />
            <span>
              {isSaving
                ? 'Guardando...'
                : targetType === 'general'
                ? 'Guardar Rutina General'
                : 'Guardar Rutina del Socio'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

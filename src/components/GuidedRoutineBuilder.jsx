import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Bot,
  Check,
  Dumbbell,
  Flame,
  Globe,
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
  parseVoiceRoutineTranscript,
} from '../utils/exerciseCatalog';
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
  return /^coach\s/i.test(clean) ? clean : `Coach ${clean}`;
}

export default function GuidedRoutineBuilder({
  mode = 'admin', // 'admin' | 'coach'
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
      return String(coachSession?.name || activeUser?.nombre || 'Osvaldo Sánchez').trim();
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

  const existingGeneralRoutine = useMemo(
    () => (memberRoutines || []).find((r) => Boolean(r?.is_general)) || null,
    [memberRoutines]
  );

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
    }
  }, [initialMemberId]);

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
      const cloned = cloneDays(currentLoadedRoutine.days);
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
          ? { ...day, exercises: [...(day.exercises || []), newExercise] }
          : day
      )
    );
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
      setFeedback(null);
      setAiDraftBanner(
        `Borrador IA cargado (${mappedDays.length} días${
          nextMethodology ? ` · ${nextMethodology}` : ''
        }). Revísalo, ajusta ejercicios o cargas y presiona "Guardar Rutina del Socio" cuando esté listo.`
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
      const normalizedDaysConfig = nonEmptyDays.map((d, idx) => ({
        dayIndex: idx + 1,
        dayKey: d.dayKey || '',
        label: d.label || `Día ${idx + 1}`,
        focus: d.focus || '',
        grupos: Array.isArray(d.grupos) ? d.grupos : [],
        exercises: (d.exercises || []).map((ex, eIdx) => {
          const restSecs =
            Number(ex?.rest_seconds ?? parseInt(String(ex?.rest || '90'), 10)) || 90;
          return {
            ...ex,
            uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}`,
            rest_seconds: restSecs,
            rest: `${restSecs}s`,
          };
        }),
      }));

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

  return (
    <div className="space-y-4 text-zinc-900">
      <CoachWarmupBanner />

      {/* Encabezado + Selector de Socio, Objetivo y Metodología */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-zinc-900 flex items-center gap-2">
              <Dumbbell className="h-5 w-5 text-[#E10600]" />
              Constructor del Coach (Catálogo Limpio + Dictado por Voz)
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              Arma paso a paso o dicta por voz rutinas con catálogo real filtrado (Máquinas, Peso libre y Calistenia / Sin equipo).
            </p>
          </div>
          <span className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-bold text-zinc-800">
            {exerciseCatalog.all.length} ejercicios filtrados
          </span>
        </div>

        {/* Selector de Modo: Rutina General vs Socio Específico */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setTargetType('general')}
            className={`text-left rounded-2xl border p-3.5 transition cursor-pointer ${
              targetType === 'general'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                : 'border-zinc-200 bg-slate-50 text-zinc-900 hover:border-zinc-400 hover:bg-white'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Globe className="h-4 w-4" />
              Rutina General del Gimnasio
            </div>
            <p className={`text-xs mt-1 ${targetType === 'general' ? 'text-red-100' : 'text-zinc-600'}`}>
              Rutina base que ven todos los socios en /mi-gym si aún no tienen personalizada.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTargetType('member')}
            className={`text-left rounded-2xl border p-3.5 transition cursor-pointer ${
              targetType === 'member'
                ? 'border-[#E10600] bg-[#E10600] text-white shadow-sm'
                : 'border-zinc-200 bg-slate-50 text-zinc-900 hover:border-zinc-400 hover:bg-white'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <UserCheck className="h-4 w-4" />
              Socio Específico
            </div>
            <p className={`text-xs mt-1 ${targetType === 'member' ? 'text-red-100' : 'text-zinc-600'}`}>
              Busca por nombre o ID (SOC-XXX) para crear o actualizar su rutina individual.
            </p>
          </button>
        </div>

        {/* Buscador de Socio + Objetivo + Coach */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          {targetType === 'member' && (
            <div className="md:col-span-5 space-y-2">
              <label className="block text-xs font-bold text-zinc-700">
                1. Elegir Socio (nombre o SOC-XXX)
              </label>
              <div className="relative">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Ej. Osvaldo o SOC-111..."
                  className="w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-3 py-2 text-sm font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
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
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                          isSel
                            ? 'border-[#E10600] bg-[#E10600] text-white'
                            : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                        }`}
                      >
                        <span>{m.nombre || m.name}</span>
                        {hasCustom && (
                          <span className={`rounded px-1 text-[9px] font-extrabold ${
                            isSel
                              ? 'bg-white/20 text-white'
                              : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                          }`}>
                            Personal
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {selectedMember && (memberMaxRoutines > 1 || existingMemberRoutines.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-bold text-zinc-600">
                    Rutinas ({existingMemberRoutines.length}/{memberMaxRoutines}):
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
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#E10600]'
                      }`}
                    >
                      + Nueva rutina ({existingMemberRoutines.length + 1}/{memberMaxRoutines})
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className={targetType === 'member' ? 'md:col-span-2' : 'md:col-span-4'}>
            <label className="block text-xs font-bold text-zinc-700 mb-1.5">
              Objetivo
            </label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
            >
              {GOALS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div className={targetType === 'member' ? 'md:col-span-2' : 'md:col-span-4'}>
            <label className="block text-xs font-bold text-zinc-700 mb-1.5">
              Quién asigna
            </label>
            {isCoachPanel ? (
              <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-sm font-extrabold text-zinc-900 truncate">
                Coach {resolvedAssignee.name}
              </div>
            ) : (
              <select
                value={assigneeChoice}
                onChange={(e) => setAssigneeChoice(e.target.value)}
                aria-label="Quién asigna la rutina"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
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

          <div className={targetType === 'member' ? 'md:col-span-3' : 'md:col-span-4'}>
            <label className="block text-xs font-bold text-zinc-700 mb-1.5">
              Nombre del plan
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Push / Pull / Legs 6 días"
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
          </div>
        </div>

        {/* Copiloto IA (Borrador rápido para revisión del Coach) */}
        <div className="rounded-2xl border border-zinc-200 bg-slate-50/90 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#E10600] text-white shrink-0">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-black text-zinc-900 flex flex-wrap items-center gap-1.5">
                  <span>Copiloto IA (Borrador editable)</span>
                  {aiMethodologyName && (
                    <span className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-extrabold text-[#E10600]">
                      {aiMethodologyName}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-600">
                  {targetType === 'member' && selectedMember
                    ? `Usará perfil, lesiones, historial de ${selectedMember.nombre || selectedMember.name} y máquinas activas.`
                    : 'Elige "Socio Específico" y un socio para generar un borrador personalizado.'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Días / sem
              </label>
              <select
                value={aiDaysPerWeek}
                onChange={(e) => setAiDaysPerWeek(Number(e.target.value) || 4)}
                disabled={isGeneratingAi}
                className="w-full rounded-xl border border-zinc-300 bg-white px-2.5 py-2 text-xs font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none disabled:opacity-60"
              >
                {[3, 4, 5, 6].map((dNum) => (
                  <option key={dNum} value={dNum}>
                    {dNum} días
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Sesión
              </label>
              <select
                value={aiSessionMinutes}
                onChange={(e) => setAiSessionMinutes(Number(e.target.value) || 60)}
                disabled={isGeneratingAi}
                className="w-full rounded-xl border border-zinc-300 bg-white px-2.5 py-2 text-xs font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none disabled:opacity-60"
              >
                {[45, 60, 75, 90].map((mins) => (
                  <option key={mins} value={mins}>
                    {mins} min
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Indicaciones al Copiloto IA (opcional)
              </label>
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                disabled={isGeneratingAi}
                placeholder="Ej. Priorizar espalda y glúteo, evitar press militar por hombro"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="button"
                disabled={isGeneratingAi}
                onClick={handleGenerateAiDraft}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#E10600] disabled:opacity-50 transition cursor-pointer shadow-xs"
              >
                {isGeneratingAi ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span>Generando con IA...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>Generar borrador con IA</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {aiError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {aiDraftBanner && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 flex items-start gap-2"
            >
              <Check className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{aiDraftBanner}</span>
            </div>
          )}
        </div>

        {/* Plantillas Base en 1 Clic */}
        <div className="pt-2 border-t border-zinc-200 space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#E10600]" />
            Metodología Base en 1 Clic (opcional para llenar los días rápido)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2">
            {ROUTINE_METHODOLOGIES.map((tpl) => {
              const active = methodologyId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyMethodologyTemplate(tpl)}
                  className={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                    active
                      ? 'border-[#E10600] bg-red-50/70 text-zinc-900 ring-1 ring-[#E10600]/40'
                      : 'border-zinc-200 bg-slate-50 text-zinc-800 hover:border-zinc-400 hover:bg-white'
                  }`}
                >
                  <div className="text-xs font-black text-zinc-900">{tpl.name}</div>
                  <div className="text-[11px] text-zinc-600 line-clamp-1 mt-0.5">{tpl.description}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Selector de Días + Dictado por Voz + Catálogo Filtrado + Filas Editables */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        {/* Días + Enfoque + Botón Micrófono ("Dictar rutina por voz") */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-zinc-200">
          <div className="flex flex-wrap items-center gap-1.5">
            {days.map((day, idx) => {
              const isCurrent = idx === activeDayIdx;
              const count = day.exercises?.length || 0;
              return (
                <div key={`${day.label}-${idx}`} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveDayIdx(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      isCurrent
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                    }`}
                  >
                    {day.label} ({count})
                  </button>
                  {days.length > 1 && (
                    <button
                      type="button"
                      title={`Quitar ${day.label}`}
                      onClick={() => handleRemoveDay(idx)}
                      className="ml-0.5 rounded-lg p-1 text-zinc-400 hover:text-[#E10600] cursor-pointer"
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
              className="inline-flex items-center gap-1 rounded-xl border border-dashed border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-zinc-800 hover:border-zinc-500 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar día
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={activeDay.focus || ''}
              onChange={(e) =>
                setDays((prev) =>
                  prev.map((d, idx) => (idx === activeDayIdx ? { ...d, focus: e.target.value } : d))
                )
              }
              placeholder={`Enfoque ${activeDay.label} (ej. Pecho y Tríceps)`}
              className="w-full sm:w-56 rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />

            <button
              type="button"
              onClick={handleToggleVoiceDictation}
              className={`w-full sm:w-auto justify-center whitespace-nowrap inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition cursor-pointer shadow-sm ${
                isListeningVoice
                  ? 'bg-[#E10600] text-white animate-pulse ring-2 ring-red-400/50'
                  : 'bg-[#E10600] text-white hover:brightness-110'
              }`}
            >
              {isListeningVoice ? (
                <>
                  <MicOff className="h-4 w-4 text-white shrink-0" />
                  <span>Detener dictado</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 shrink-0 text-white" />
                  <span>Dictar rutina por voz</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowManualVoiceBox((v) => !v)}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 py-2 text-xs font-bold text-zinc-800 hover:border-zinc-400 hover:bg-slate-50 cursor-pointer"
              title="Escribir o pegar dictado rápido"
            >
              <Wand2 className="h-3.5 w-3.5 text-[#E10600]" /> Texto a rutina
            </button>
          </div>
        </div>

        {/* Estado / Transcript del Dictado por Voz */}
        {(voiceStatus || voiceTranscript || showManualVoiceBox) && (
          <div className="rounded-xl border border-zinc-200 bg-slate-50 p-3.5 space-y-2.5">
            {voiceStatus && (
              <div className="text-xs font-semibold text-zinc-900 flex items-center gap-2">
                <Mic className={`h-3.5 w-3.5 shrink-0 ${isListeningVoice ? 'text-[#E10600] animate-bounce' : 'text-zinc-500'}`} />
                <span>{voiceStatus}</span>
              </div>
            )}
            {(showManualVoiceBox || voiceTranscript) && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder='Ej: Press inclinado con mancuernas 4 de 10, lagartijas 3 de 15, fondos 4 de 12'
                  className="flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => appendParsedVoiceExercises(voiceTranscript)}
                  className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Convertir a filas en {activeDay.label}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Catálogo 102 Ejercicios: Filtrado por Grupo Muscular y Tipo de Equipo */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#E10600]" />
              2. Elige grupo muscular o equipo ({visibleCatalogItems.length} ejercicios)
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={exerciseSearch}
                onChange={(e) => setExerciseSearch(e.target.value)}
                placeholder="Buscar ejercicio o máquina..."
                className="w-full rounded-xl border border-zinc-300 bg-white pl-8 pr-2.5 py-1.5 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['Todos', ...EXERCISE_GROUPS].map((cat) => {
              const active = selectedCategory === cat;
              const isCal = cat === EXERCISE_GROUP_CALISTHENICS;
              const count =
                cat === 'Todos'
                  ? (exerciseCatalog.all || []).length
                  : (exerciseCatalog.byGroup[cat] || []).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {isCal && <Flame className="h-3.5 w-3.5" />}
                  <span>{cat}</span>
                  <span className={`font-mono text-[10px] ${active ? 'text-red-100' : 'text-zinc-500'}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filtro por Grupo Muscular (10 grupos) */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-extrabold uppercase text-zinc-600 mr-1">Músculo:</span>
            {['Todos', ...EXERCISE_MUSCLE_GROUPS].map((mg) => {
              const active = selectedMuscleFilter === mg;
              return (
                <button
                  key={`builder-mg-${mg}`}
                  type="button"
                  onClick={() => setSelectedMuscleFilter(mg)}
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {mg}
                </button>
              );
            })}
          </div>

          {/* Filtro por Tipo de Equipo */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] font-extrabold uppercase text-zinc-600 mr-1">Equipo:</span>
            {['Todos', ...EXERCISE_EQUIPMENT_TYPES].map((eq) => {
              const active = selectedEquipmentFilter === eq;
              return (
                <button
                  key={`builder-eq-${eq}`}
                  type="button"
                  onClick={() => setSelectedEquipmentFilter(eq)}
                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'border-amber-500 bg-amber-500 text-zinc-950'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-slate-50'
                  }`}
                >
                  {eq}
                </button>
              );
            })}
          </div>

          {/* Tarjetas de Ejercicios con etiqueta discreta de máquina/equipo */}
          {visibleCatalogItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-slate-50 p-4 text-xs text-zinc-600">
              No hay ejercicios disponibles con los filtros seleccionados.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-0.5">
              {visibleCatalogItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleAddCatalogItem(item)}
                  className="text-left rounded-xl border border-zinc-200 bg-slate-50 hover:border-[#E10600] hover:bg-white p-2.5 flex items-center justify-between gap-2 transition cursor-pointer group"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-extrabold text-zinc-900 truncate">
                      {item.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-[#E10600]">
                        {item.muscle_group || item.muscle || item.category}
                      </span>
                      <span className="rounded-md border border-zinc-200 bg-white px-1.5 py-0.2 text-[10px] font-semibold text-zinc-600 truncate max-w-[155px]">
                        {item.machine_name || item.equipment_type || item.category}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-zinc-200 text-zinc-800 text-xs font-bold group-hover:bg-[#E10600] group-hover:text-white transition">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Lista Editable de Ejercicios en el Día Actual */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-zinc-900">
                3. Ejercicios editables en {activeDay.label} ({activeDay.exercises?.length || 0})
              </h3>
              {(() => {
                const dayCount = activeDay.exercises?.length || 0;
                const meetsRecommended = dayCount >= 7;
                return (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                      meetsRecommended
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    Ejercicios en rutina: {dayCount} / 7-8 recomendados
                    {meetsRecommended ? ' ✓' : ' (agrega más)'}
                  </span>
                );
              })()}
            </div>
            <span className="text-xs font-semibold text-zinc-600">
              Total en rutina: {totalExercisesCount} ejercicio(s) en {days.length} día(s)
            </span>
          </div>

          {!activeDay.exercises || activeDay.exercises.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-slate-50 p-6 text-center text-xs text-zinc-600">
              Usa los botones de arriba, elige una metodología o presiona <strong>&ldquo;Dictar rutina por voz&rdquo;</strong> para llenar {activeDay.label}.
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeDay.exercises.map((ex, exIdx) => (
                <div
                  key={ex.uid}
                  className="rounded-xl border border-zinc-200 bg-slate-50 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="rounded-md bg-red-50 border border-red-200 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#E10600] shrink-0">
                        #{exIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={ex.name}
                        onChange={(e) => handleUpdateExercise(ex.uid, { name: e.target.value })}
                        className="flex-1 min-w-0 rounded-lg border border-transparent hover:border-zinc-300 focus:border-[#E10600] bg-transparent focus:bg-white px-2 py-0.5 text-sm font-extrabold text-zinc-900 focus:outline-none"
                      />
                      <span className="hidden sm:inline rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700 shrink-0">
                        {ex.category || 'Ejercicio'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveExercise(ex.uid)}
                      title="Quitar ejercicio"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white hover:text-[#E10600] cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                    {/* Series */}
                    <div className="lg:col-span-3 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-zinc-600 mr-1">Series:</span>
                      {SERIES_QUICK_OPTIONS.map((sVal) => (
                        <button
                          key={sVal}
                          type="button"
                          onClick={() => handleUpdateExercise(ex.uid, { series: sVal })}
                          className={`rounded-lg border px-2 py-1 font-mono text-xs font-extrabold cursor-pointer transition ${
                            String(ex.series) === sVal
                              ? 'border-[#E10600] bg-[#E10600] text-white'
                              : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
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
                        className="w-11 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-center font-mono text-xs font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>

                    {/* Repeticiones */}
                    <div className="lg:col-span-4 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-zinc-600 mr-1">Reps:</span>
                      {REPS_QUICK_OPTIONS.map((rVal) => (
                        <button
                          key={rVal}
                          type="button"
                          onClick={() => handleUpdateExercise(ex.uid, { reps: rVal })}
                          className={`rounded-lg border px-2 py-1 text-xs font-bold cursor-pointer transition ${
                            String(ex.reps) === rVal
                              ? 'border-[#E10600] bg-[#E10600] text-white'
                              : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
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
                        className="w-16 rounded-lg border border-zinc-300 bg-white px-1.5 py-1 text-center font-mono text-xs font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>

                    {/* Descanso */}
                    <div className="lg:col-span-3 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-zinc-600 mr-1">Descanso:</span>
                      {REST_QUICK_OPTIONS.map((restVal) => (
                        <button
                          key={restVal}
                          type="button"
                          onClick={() => handleUpdateExercise(ex.uid, { rest: restVal })}
                          className={`rounded-lg border px-1.5 py-1 font-mono text-[11px] font-bold cursor-pointer transition ${
                            String(ex.rest || '60s') === restVal
                              ? 'border-[#E10600] bg-[#E10600] text-white'
                              : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                          }`}
                        >
                          {restVal}
                        </button>
                      ))}
                    </div>

                    {/* Nota breve */}
                    <div className="lg:col-span-2">
                      <input
                        type="text"
                        value={ex.notes || ''}
                        onChange={(e) => handleUpdateExercise(ex.uid, { notes: e.target.value })}
                        placeholder="Nota..."
                        className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Resumen / Notas generales del plan (editable antes de guardar) */}
        <div className="space-y-1.5 pt-2 border-t border-zinc-200">
          <label className="block text-xs font-bold text-zinc-700">
            Resumen y notas generales del plan (opcional · incluye resumen del Coach IA si aplica)
          </label>
          <textarea
            rows={2}
            value={routineNotes}
            onChange={(e) => setRoutineNotes(e.target.value)}
            placeholder="Indicaciones generales de progresión, RIR o cuidados para el socio..."
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none resize-y"
          />
        </div>

        {openRequestsForSelectedMember.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
            <label className="flex items-start gap-2.5 text-xs font-bold text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={resolveOpenRequests}
                onChange={(e) => setResolveOpenRequests(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E10600] cursor-pointer"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <BellRing className="h-3.5 w-3.5 text-amber-600" />
                  Marcar solicitud abierta del socio como &ldquo;Atendida&rdquo; al guardar
                </div>
                <div className="text-[11px] font-normal text-amber-800 mt-0.5">
                  {openRequestsForSelectedMember
                    .map((r) => r.request_type || r.requestType || 'Solicitud al coach')
                    .join(' · ')}
                </div>
              </div>
            </label>
          </div>
        )}

        {feedback && (
          <div
            role={feedback.ok ? 'status' : 'alert'}
            className={`rounded-xl border px-4 py-2.5 text-xs font-bold flex items-center gap-2 ${
              feedback.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.ok && <Check className="h-4 w-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Pie: Firma + Guardar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-200">
          <div className="text-xs font-semibold text-zinc-600">
            Firma visible en /mi-gym:{' '}
            <strong className="text-zinc-900">
              {targetType === 'general'
                ? 'Rutina General del Gimnasio · Puedes pedir tu rutina personalizada al Coach'
                : resolvedAssignee.role === 'Admin'
                ? 'Rutina personalizada · Asignada por Admin'
                : `Rutina personalizada · Asignada por Coach ${resolvedAssignee.name}`}
            </strong>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-extrabold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <Check className="h-4 w-4" />
            {isSaving
              ? 'Guardando...'
              : targetType === 'general'
              ? 'Guardar Rutina General'
              : 'Guardar Rutina del Socio'}
          </button>
        </div>
      </section>
    </div>
  );
}

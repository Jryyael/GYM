import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Dumbbell,
  Flame,
  Globe,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  CALISTHENICS_CATEGORY,
  CALISTHENICS_EXERCISES,
  GYM_MACHINE_CATEGORIES,
} from '../data/mockData';
import { normalizeText } from '../utils/memberEnrich';

const SERIES_QUICK_OPTIONS = ['3', '4', '5'];
const REPS_QUICK_OPTIONS = ['10', '12', '15', 'Al fallo', '15 min'];
const BUILDER_CATEGORIES = [...GYM_MACHINE_CATEGORIES, CALISTHENICS_CATEGORY];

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
    label: d?.label || `Día ${idx + 1}`,
    focus: d?.focus || '',
    exercises: Array.isArray(d?.exercises)
      ? d.exercises.map((ex, eIdx) => ({
          uid: ex?.uid || `EX-${idx + 1}-${eIdx + 1}-${Date.now()}`,
          sourceType: ex?.sourceType === 'calistenia' || !ex?.machineId ? 'calistenia' : 'machine',
          machineId: ex?.machineId || null,
          category: ex?.category || '',
          name: ex?.name || ex?.nombre || 'Ejercicio',
          series: String(ex?.series || '4'),
          reps: String(ex?.reps || '12'),
          notes: String(ex?.notes || ex?.notas || ''),
        }))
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

  const activeMachines = useMemo(
    () =>
      [...(machines || [])]
        .filter(
          (m) =>
            m &&
            m.is_active !== false &&
            (!m.estado || m.estado === 'activa')
        )
        .sort((a, b) => Number(a?.sort_order ?? 999) - Number(b?.sort_order ?? 999)),
    [machines]
  );

  const activeCoaches = useMemo(
    () =>
      (coaches || []).filter((c) => c && c.is_active !== false),
    [coaches]
  );

  const lockedCoachName = useMemo(() => {
    if (isCoachPanel) {
      return String(coachSession?.name || activeUser?.nombre || 'Coach Principal').trim();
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

  const existingMemberRoutine = useMemo(() => {
    if (!selectedMemberId) return null;
    return (
      (memberRoutines || []).find(
        (r) => !r?.is_general && String(r?.member_id || '') === String(selectedMemberId)
      ) || null
    );
  }, [memberRoutines, selectedMemberId]);

  const currentLoadedRoutine = targetType === 'general' ? existingGeneralRoutine : existingMemberRoutine;

  const [title, setTitle] = useState('Rutina General del Gimnasio');
  const [days, setDays] = useState(() => [createEmptyDay(1)]);
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState(BUILDER_CATEGORIES[0]);
  const [resolveOpenRequests, setResolveOpenRequests] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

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
    if (currentLoadedRoutine) {
      setTitle(
        currentLoadedRoutine.title ||
          (targetType === 'general' ? 'Rutina General del Gimnasio' : 'Rutina Personalizada')
      );
      setDays(cloneDays(currentLoadedRoutine.days));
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
      setDays([createEmptyDay(1)]);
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

  const activeDay = days[activeDayIdx] || days[0] || createEmptyDay(1);

  const visibleCatalogItems = useMemo(() => {
    if (selectedCategory === CALISTHENICS_CATEGORY) {
      return CALISTHENICS_EXERCISES.map((ex) => ({
        key: ex.id,
        sourceType: 'calistenia',
        machineId: null,
        category: CALISTHENICS_CATEGORY,
        name: ex.name,
        notes: ex.notes,
        quantity: null,
      }));
    }
    return activeMachines
      .filter((m) => (m.category || 'Torso, espalda y abdomen') === selectedCategory)
      .map((m) => ({
        key: m.id,
        sourceType: 'machine',
        machineId: m.id,
        category: m.category || selectedCategory,
        name: m.name || m.nombre || 'Equipo',
        notes: m.notes || m.notas || '',
        quantity: Number(m.quantity ?? m.unidadesTotales ?? 1),
      }));
  }, [selectedCategory, activeMachines]);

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
    const defaultReps = item.category === 'Cardio' ? '15 min' : '12';
    const newExercise = {
      uid: `EX-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sourceType: item.sourceType,
      machineId: item.machineId,
      category: item.category,
      name: item.name,
      series: '4',
      reps: defaultReps,
      notes: '',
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
        message: 'Haz clic en al menos una máquina o ejercicio de calistenia para armar el día.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        id: currentLoadedRoutine?.id || '',
        gym_id: gymId,
        is_general: targetType === 'general',
        member_id: targetType === 'general' ? null : selectedMemberId,
        assigned_by_name: resolvedAssignee.name,
        assigned_by_role: resolvedAssignee.role,
        title:
          title.trim() ||
          (targetType === 'general' ? 'Rutina General del Gimnasio' : 'Rutina Personalizada'),
        days: nonEmptyDays.map((d, idx) => ({
          dayIndex: idx + 1,
          label: d.label || `Día ${idx + 1}`,
          focus: d.focus || '',
          exercises: d.exercises,
        })),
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
          message: res?.message || 'No se pudo guardar la rutina.',
        });
      } else {
        setFeedback({
          ok: true,
          message:
            res?.message ||
            (targetType === 'general'
              ? 'Rutina General guardada y visible en /mi-gym.'
              : `Rutina de ${selectedMember?.nombre || selectedMemberId} guardada en Supabase.`),
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        message: err?.message || 'Error al guardar la rutina.',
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
    <div className="space-y-4">
      {/* Encabezado + Selector de Modo y Firma */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-neutral-950 flex items-center gap-2">
              <Dumbbell className="h-5 w-5" />
              Asignar Rutinas (Clics Guiados)
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Arma rutinas por días con máquinas activas reales de Supabase y ejercicios de Calistenia y Funcional.
            </p>
          </div>
          <span className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono text-xs font-bold text-neutral-800">
            {activeMachines.length} máquinas disponibles · {CALISTHENICS_EXERCISES.length} calistenia
          </span>
        </div>

        {/* Selector de Modo: Rutina General vs Socio Específico */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setTargetType('general')}
            className={`text-left rounded-2xl border p-3.5 transition cursor-pointer ${
              targetType === 'general'
                ? 'border-neutral-950 bg-neutral-950 text-white shadow-xs'
                : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-neutral-400'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <Globe className="h-4 w-4" />
              Rutina General
            </div>
            <p
              className={`text-xs mt-1 ${
                targetType === 'general' ? 'text-neutral-300' : 'text-neutral-500'
              }`}
            >
              Rutina base que ven todos los socios en /mi-gym cuando no tienen personalizada.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTargetType('member')}
            className={`text-left rounded-2xl border p-3.5 transition cursor-pointer ${
              targetType === 'member'
                ? 'border-neutral-950 bg-neutral-950 text-white shadow-xs'
                : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-neutral-400'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <UserCheck className="h-4 w-4" />
              Socio Específico
            </div>
            <p
              className={`text-xs mt-1 ${
                targetType === 'member' ? 'text-neutral-300' : 'text-neutral-500'
              }`}
            >
              Busca por nombre o ID (SOC-XXX) para crear o editar su rutina personalizada.
            </p>
          </button>
        </div>

        {/* Buscador de Socio + Selector de Quién Asigna */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          {targetType === 'member' && (
            <div className="md:col-span-6 space-y-2">
              <label className="block text-xs font-bold text-neutral-700">
                Buscar Socio (nombre o SOC-XXX)
              </label>
              <div className="relative">
                <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Ej. Osvaldo o SOC-111..."
                  className="w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
                {filteredMembers.length === 0 ? (
                  <span className="text-xs text-neutral-500">Sin socios que coincidan.</span>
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
                            ? 'border-neutral-950 bg-neutral-950 text-white'
                            : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-400'
                        }`}
                      >
                        <span>{m.nombre || m.name}</span>
                        <span className={`font-mono text-[10px] ${isSel ? 'text-neutral-300' : 'text-neutral-500'}`}>
                          {m.id}
                        </span>
                        {hasCustom && (
                          <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-extrabold text-emerald-600">
                            Personal
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className={targetType === 'member' ? 'md:col-span-3' : 'md:col-span-6'}>
            <label className="block text-xs font-bold text-neutral-700 mb-1.5">
              Quién asigna la rutina
            </label>
            {isCoachPanel ? (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-extrabold text-neutral-950">
                Coach {resolvedAssignee.name}
              </div>
            ) : (
              <select
                value={assigneeChoice}
                onChange={(e) => setAssigneeChoice(e.target.value)}
                aria-label="Quién asigna la rutina"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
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

          <div className={targetType === 'member' ? 'md:col-span-3' : 'md:col-span-6'}>
            <label className="block text-xs font-bold text-neutral-700 mb-1.5">
              Nombre del plan (opcional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Hipertrofia 4 días"
              className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Selector de Días + Catálogo por Clics + Ejercicios del Día */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        {/* Pestañas de Días */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-200">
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
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-400'
                    }`}
                  >
                    {day.label} ({count})
                  </button>
                  {days.length > 1 && (
                    <button
                      type="button"
                      title={`Quitar ${day.label}`}
                      onClick={() => handleRemoveDay(idx)}
                      className="ml-0.5 rounded-lg p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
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
              className="inline-flex items-center gap-1 rounded-xl border border-dashed border-neutral-400 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar día
            </button>
          </div>

          <input
            type="text"
            value={activeDay.focus || ''}
            onChange={(e) =>
              setDays((prev) =>
                prev.map((d, idx) => (idx === activeDayIdx ? { ...d, focus: e.target.value } : d))
              )
            }
            placeholder={`Enfoque ${activeDay.label} (ej. Pecho y Tríceps)`}
            className="w-full sm:w-64 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-900 focus:bg-white focus:border-neutral-950 focus:outline-none"
          />
        </div>

        {/* Categorías Clickables */}
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-neutral-600 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            1. Elige categoría y haz clic para agregar al {activeDay.label}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BUILDER_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              const isCal = cat === CALISTHENICS_CATEGORY;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    active
                      ? isCal
                        ? 'border-amber-500 bg-amber-500 text-neutral-950'
                        : 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-400'
                  }`}
                >
                  {isCal && <Flame className="h-3.5 w-3.5" />}
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Chips de Máquinas / Calistenia */}
          {visibleCatalogItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4 text-xs text-neutral-500">
              No hay máquinas disponibles (`is_active = true`) en la categoría <strong>{selectedCategory}</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {visibleCatalogItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleAddCatalogItem(item)}
                  className="text-left rounded-xl border border-neutral-200 bg-neutral-50 hover:border-neutral-950 hover:bg-white p-2.5 flex items-center justify-between gap-2 transition cursor-pointer group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-neutral-950 truncate">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-neutral-500 truncate">
                      {item.notes || item.category}
                      {item.quantity ? ` · ${item.quantity} u.` : ''}
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-neutral-950 text-white text-xs font-bold group-hover:scale-105 transition">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Lista de Ejercicios en el Día Actual */}
        <div className="space-y-2.5 pt-2 border-t border-neutral-200">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-neutral-950">
              2. Ejercicios en {activeDay.label} ({activeDay.exercises?.length || 0})
            </h3>
            <span className="text-xs text-neutral-500">
              Total en rutina: {totalExercisesCount} ejercicio(s) en {days.length} día(s)
            </span>
          </div>

          {!activeDay.exercises || activeDay.exercises.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-xs text-neutral-500">
              Haz clic en cualquier máquina o ejercicio de <strong>Calistenia y Funcional</strong> arriba para agregarlo a {activeDay.label}.
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeDay.exercises.map((ex, exIdx) => (
                <div
                  key={ex.uid}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-neutral-950 px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                          #{exIdx + 1}
                        </span>
                        <span className="text-sm font-extrabold text-neutral-950">{ex.name}</span>
                        <span className="rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-600">
                          {ex.category || 'Ejercicio'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveExercise(ex.uid)}
                      title="Quitar ejercicio"
                      className="rounded-lg p-1.5 text-neutral-400 hover:bg-white hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                    {/* Selectores rápidos de Series */}
                    <div className="md:col-span-3 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-neutral-600 mr-1">Series:</span>
                      {SERIES_QUICK_OPTIONS.map((sVal) => (
                        <button
                          key={sVal}
                          type="button"
                          onClick={() => handleUpdateExercise(ex.uid, { series: sVal })}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold cursor-pointer transition ${
                            String(ex.series) === sVal
                              ? 'border-neutral-950 bg-neutral-950 text-white'
                              : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950'
                          }`}
                        >
                          {sVal}
                        </button>
                      ))}
                    </div>

                    {/* Selectores rápidos de Repeticiones / Tiempo */}
                    <div className="md:col-span-5 flex flex-wrap items-center gap-1">
                      <span className="text-[11px] font-bold text-neutral-600 mr-1">Reps:</span>
                      {REPS_QUICK_OPTIONS.map((rVal) => (
                        <button
                          key={rVal}
                          type="button"
                          onClick={() => handleUpdateExercise(ex.uid, { reps: rVal })}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer transition ${
                            String(ex.reps) === rVal
                              ? 'border-neutral-950 bg-neutral-950 text-white'
                              : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950'
                          }`}
                        >
                          {rVal}
                        </button>
                      ))}
                    </div>

                    {/* Nota breve opcional */}
                    <div className="md:col-span-4">
                      <input
                        type="text"
                        value={ex.notes || ''}
                        onChange={(e) => handleUpdateExercise(ex.uid, { notes: e.target.value })}
                        placeholder="Nota opcional (ej. pausa 2s)"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Resolución rápida de solicitud abierta en public.coach_requests */}
        {openRequestsForSelectedMember.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
            <label className="flex items-start gap-2.5 text-xs font-bold text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={resolveOpenRequests}
                onChange={(e) => setResolveOpenRequests(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-neutral-950 cursor-pointer"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <BellRing className="h-3.5 w-3.5 text-amber-700" />
                  Marcar solicitud abierta del socio como &ldquo;Atendida&rdquo; al guardar
                </div>
                <div className="text-[11px] font-normal text-amber-900 mt-0.5">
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
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            {feedback.ok && <Check className="h-4 w-4 shrink-0" />}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Pie: Firma + Guardar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-neutral-200">
          <div className="text-xs font-semibold text-neutral-700">
            Firma visible en /mi-gym:{' '}
            <strong className="text-neutral-950">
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
            style={theme?.buttonStyle}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 text-white px-5 py-2.5 text-sm font-extrabold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            {isSaving
              ? 'Guardando en Supabase...'
              : targetType === 'general'
              ? 'Guardar Rutina General'
              : 'Guardar Rutina del Socio'}
          </button>
        </div>
      </section>
    </div>
  );
}

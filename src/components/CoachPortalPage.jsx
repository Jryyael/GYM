import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Clock,
  Dumbbell,
  ExternalLink,
  KeyRound,
  LogOut,
  Phone,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { filterCollectionByGymId } from '../services/gymApi';
import {
  authenticateCoachPortalInSupabase,
  fetchCoachRequestsFromCloud,
  fetchCoachesFromCloud,
  fetchGymMachinesFromCloud,
  fetchMemberRoutinesFromCloud,
  isSupabaseConfigured,
  pullGymDataFromCloud,
  resolveCoachRequestInCloud,
  upsertMemberRoutineInCloud,
} from '../services/syncEngine';
import { analyzeWorkoutProgressAndStaleSessions } from '../utils/attendanceUtils';
import { resolveManualCoachRoutine } from '../utils/routineEngine';
import {
  DEFAULT_GYM_ID,
  clearCoachSession,
  loadCoachSession,
  normalizarTelefono,
  saveCoachSession,
} from '../utils/storage';
import GuidedRoutineBuilder from './GuidedRoutineBuilder';
import CoachRoutineBuilder from './CoachRoutineBuilder';
import BlackHorseLogo from './BlackHorseLogo';

export default function CoachPortalPage({
  gymState,
  tenantSlug = 'default',
  theme,
  onSaveManualCoachRoutine,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
  onRemoteSyncPatch,
}) {
  const gymConfig = gymState?.gymConfig || {};
  const gymId = gymConfig?.gym_id || DEFAULT_GYM_ID;

  const [coachSession, setCoachSession] = useState(() => loadCoachSession());
  const [phoneInput, setPhoneInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState('requests'); // 'requests' | 'assign' | 'routines'
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [assignMemberId, setAssignMemberId] = useState('');
  const [remoteRequests, setRemoteRequests] = useState([]);
  const [remoteMembers, setRemoteMembers] = useState([]);
  const [remoteLogs, setRemoteLogs] = useState([]);
  const [remoteMachines, setRemoteMachines] = useState([]);
  const [remoteMemberRoutines, setRemoteMemberRoutines] = useState([]);
  const [actionFeedback, setActionFeedback] = useState('');

  const localCoaches = useMemo(
    () => filterCollectionByGymId(gymState?.coaches || [], gymId),
    [gymState?.coaches, gymId]
  );

  const membersList = useMemo(() => {
    const base = filterCollectionByGymId(gymState?.members || [], gymId);
    if (remoteMembers.length === 0) return base;
    const byId = new Map(base.map((m) => [m.id, m]));
    remoteMembers.forEach((rm) => {
      if (rm?.id) byId.set(rm.id, { ...(byId.get(rm.id) || {}), ...rm });
    });
    return Array.from(byId.values());
  }, [gymState?.members, remoteMembers, gymId]);

  const accessLogsList = useMemo(() => {
    const base = filterCollectionByGymId(gymState?.accessLogs || [], gymId);
    if (remoteLogs.length === 0) return base;
    const byId = new Map(base.map((l) => [l.id, l]));
    remoteLogs.forEach((rl) => {
      if (rl?.id) byId.set(rl.id, rl);
    });
    return Array.from(byId.values());
  }, [gymState?.accessLogs, remoteLogs, gymId]);

  // Máquinas ordenadas por sort_order desde Supabase (gym_machines) o estado local
  const allMachines = useMemo(() => {
    const base = filterCollectionByGymId(gymState?.machines || [], gymId);
    const list = remoteMachines.length > 0 ? remoteMachines : base;
    return [...list].sort(
      (a, b) => Number(a?.sort_order ?? 999) - Number(b?.sort_order ?? 999)
    );
  }, [gymState?.machines, remoteMachines, gymId]);

  const combinedMemberRoutines = useMemo(() => {
    const localList = filterCollectionByGymId(gymState?.memberRoutines || [], gymId);
    const merged = [];
    const seen = new Set();
    [...remoteMemberRoutines, ...localList].forEach((r) => {
      if (!r) return;
      const key = r.is_general ? 'GENERAL' : `MEM:${r.member_id || r.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    });
    return merged;
  }, [remoteMemberRoutines, gymState?.memberRoutines, gymId]);

  useEffect(() => {
    if (!coachSession?.id || !isSupabaseConfigured()) return undefined;
    let active = true;
    Promise.all([
      fetchCoachRequestsFromCloud(gymId),
      fetchGymMachinesFromCloud(gymId),
      fetchMemberRoutinesFromCloud(gymId),
      pullGymDataFromCloud(gymId, { slug: tenantSlug }),
    ]).then(([reqRes, machinesRes, routinesRes, pullRes]) => {
      if (!active) return;
      if (reqRes?.ok && Array.isArray(reqRes.requests)) {
        setRemoteRequests(reqRes.requests);
      }
      if (machinesRes?.ok && Array.isArray(machinesRes.machines)) {
        setRemoteMachines(machinesRes.machines);
      }
      if (routinesRes?.ok && Array.isArray(routinesRes.routines)) {
        setRemoteMemberRoutines(routinesRes.routines);
      }
      if (pullRes?.ok) {
        if (Array.isArray(pullRes.members)) setRemoteMembers(pullRes.members);
        if (Array.isArray(pullRes.accessLogs)) setRemoteLogs(pullRes.accessLogs);
        if (Array.isArray(pullRes.machines) && (!machinesRes?.ok || pullRes.machines.length > 0)) {
          setRemoteMachines(pullRes.machines);
        }
        if (Array.isArray(pullRes.memberRoutines) && (!routinesRes?.ok || pullRes.memberRoutines.length > 0)) {
          setRemoteMemberRoutines(pullRes.memberRoutines);
        }
        if (Array.isArray(pullRes.coachRequests) && pullRes.coachRequests.length > 0) {
          setRemoteRequests(pullRes.coachRequests);
        }
        onRemoteSyncPatch?.(pullRes);
      }
    });
    return () => {
      active = false;
    };
  }, [coachSession?.id, gymId, tenantSlug]);

  const combinedRequests = useMemo(() => {
    const localReqs = filterCollectionByGymId(gymState?.frequencyRequests || [], gymId);
    const byId = new Map();
    remoteRequests.forEach((r) => {
      if (r?.id) byId.set(r.id, r);
    });
    localReqs.forEach((r) => {
      if (r?.id && !byId.has(r.id)) byId.set(r.id, r);
    });
    return Array.from(byId.values()).sort((a, b) =>
      String(b.created_at || b.createdAt || '').localeCompare(String(a.created_at || a.createdAt || ''))
    );
  }, [remoteRequests, gymState?.frequencyRequests, gymId]);

  const myRequests = useMemo(() => {
    if (!coachSession?.id) return [];
    const coachNameLow = String(coachSession.name || '').trim().toLowerCase();
    return combinedRequests.filter((r) => {
      const targetId = String(r.coach_id || r.coachId || '').trim();
      const targetName = String(r.coach_name || r.coachName || r.coachAsignado || '').trim().toLowerCase();
      if (!targetId && (!targetName || targetName === 'coach general')) return true;
      if (targetId && targetId === coachSession.id) return true;
      if (coachNameLow && targetName && targetName === coachNameLow) return true;
      return false;
    });
  }, [combinedRequests, coachSession]);

  const pendingCount = useMemo(
    () =>
      myRequests.filter(
        (r) => String(r.status || r.estado || 'pendiente').toLowerCase() === 'pendiente'
      ).length,
    [myRequests]
  );

  const filteredMembers = useMemo(() => {
    const q = String(memberSearch || '').trim().toLowerCase();
    if (!q) return membersList.slice(0, 40);
    return membersList
      .filter((m) =>
        `${m.nombre || ''} ${m.name || ''} ${m.id || ''} ${m.telefono || ''} ${m.phone || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 40);
  }, [membersList, memberSearch]);

  const selectedMember = useMemo(
    () => membersList.find((m) => m.id === selectedMemberId) || filteredMembers[0] || null,
    [membersList, selectedMemberId, filteredMembers]
  );

  const selectedMemberManualResolved = useMemo(() => {
    if (!selectedMember?.rutinaManual) return null;
    return resolveManualCoachRoutine({
      manualRoutine: selectedMember.rutinaManual,
      machines: allMachines,
      timeSlot: gymState?.timeSlot || 'pico',
      memberName: selectedMember.nombre || selectedMember.name,
      fallbackCoachNombre: coachSession?.name || 'Coach',
    });
  }, [selectedMember, allMachines, gymState?.timeSlot, coachSession?.name]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setAuthError('');
    const cleanPhone = normalizarTelefono(phoneInput);
    const cleanPin = String(pinInput || '').replace(/\D/g, '').trim();
    if (cleanPhone.length !== 10) {
      setAuthError('Ingresa tu teléfono de 10 dígitos.');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setAuthError('Ingresa tu PIN numérico de 4 dígitos.');
      return;
    }

    setIsLoggingIn(true);
    try {
      let matchedCoach = null;
      if (isSupabaseConfigured()) {
        const cloudRes = await authenticateCoachPortalInSupabase({
          phone: cleanPhone,
          pin: cleanPin,
          gymId,
        });
        if (cloudRes?.ok && cloudRes.coach) {
          matchedCoach = cloudRes.coach;
        } else {
          // Verificar si hay listado cloud para distinguir inactivo/incorrecto vs tabla vacía
          const listRes = await fetchCoachesFromCloud(gymId, { activeOnly: false });
          if (listRes.ok && listRes.coaches.length > 0) {
            setAuthError(cloudRes.message || 'Teléfono o PIN incorrecto, o coach inactivo.');
            return;
          }
        }
      }

      if (!matchedCoach) {
        matchedCoach = localCoaches.find(
          (c) =>
            c.is_active !== false &&
            normalizarTelefono(c.phone || '') === cleanPhone &&
            String(c.pin || '').trim() === cleanPin
        );
      }

      if (!matchedCoach) {
        setAuthError('Credenciales inválidas o tu perfil de Coach está inactivo.');
        return;
      }

      const saved = saveCoachSession(matchedCoach);
      setCoachSession(saved);
      setPhoneInput('');
      setPinInput('');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    clearCoachSession();
    setCoachSession(null);
    setActionFeedback('');
  };

  const handleUpdateRequestStatus = async (req, nextAccion) => {
    setActionFeedback('');
    const nextStatus =
      nextAccion === 'en_proceso'
        ? 'en_proceso'
        : nextAccion === 'aprobar'
        ? 'aprobada'
        : 'atendida';

    setRemoteRequests((prev) =>
      prev.map((item) =>
        item.id === req.id ? { ...item, status: nextStatus, estado: nextStatus } : item
      )
    );
    if (onResolveFrequencyRequest) {
      await onResolveFrequencyRequest(req.id, nextAccion, { authorizedCoachSession: coachSession });
    } else if (isSupabaseConfigured()) {
      await resolveCoachRequestInCloud({ id: req.id, status: nextStatus });
    }
    setActionFeedback(
      nextStatus === 'en_proceso'
        ? `Solicitud de ${req.member_name || req.memberNombre} marcada "En proceso".`
        : `Solicitud de ${req.member_name || req.memberNombre} marcada como "Atendida".`
    );
  };

  const handleSaveCoachMemberRoutine = async (payload, options = {}) => {
    const resolveIds = Array.isArray(options?.resolveRequestIds)
      ? options.resolveRequestIds.filter(Boolean)
      : [];

    if (resolveIds.length > 0) {
      setRemoteRequests((prev) =>
        prev.map((item) =>
          resolveIds.includes(item.id)
            ? { ...item, status: 'atendida', estado: 'atendida' }
            : item
        )
      );
    }

    if (onSaveMemberRoutine) {
      const res = await onSaveMemberRoutine(payload, options);
      if (res?.routine) {
        setRemoteMemberRoutines((prev) => {
          const filtered = prev.filter((r) =>
            res.routine.is_general
              ? !r.is_general
              : r.is_general || String(r.member_id || '') !== String(res.routine.member_id || '')
          );
          return [res.routine, ...filtered];
        });
      }
      if (res?.ok !== false) {
        setActionFeedback(res?.message || 'Rutina guardada correctamente.');
      }
      return res;
    }

    const savedRow = {
      ...payload,
      id:
        payload.id ||
        (payload.is_general ? `GENERAL-${gymId}` : `RTN-${payload.member_id || Date.now()}`),
      gym_id: gymId,
      updated_at: new Date().toISOString(),
    };
    setRemoteMemberRoutines((prev) => {
      const filtered = prev.filter((r) =>
        savedRow.is_general
          ? !r.is_general
          : r.is_general || String(r.member_id || '') !== String(savedRow.member_id || '')
      );
      return [savedRow, ...filtered];
    });
    if (isSupabaseConfigured()) {
      const cloudRes = await upsertMemberRoutineInCloud(savedRow, gymId);
      if (resolveIds.length > 0) {
        await Promise.all(
          resolveIds.map((rid) => resolveCoachRequestInCloud({ id: rid, status: 'atendida' }))
        );
      }
      if (!cloudRes.ok) {
        return { ok: false, message: cloudRes.message };
      }
      setActionFeedback(cloudRes.message);
      return cloudRes;
    }
    setActionFeedback('Rutina guardada.');
    return { ok: true, routine: savedRow };
  };

  const navigatePanel = (targetPath) => {
    if (typeof window !== 'undefined') {
      window.location.href = targetPath;
    }
  };

  if (!coachSession) {
    const adminHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/admin` : '/admin';
    const portalHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/mi-gym` : '/mi-gym';
    const coachHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/coach` : '/coach';

    return (
      <div className="bh-light-shell min-h-screen w-full bg-[#F8FAFC] text-[#0F172A] flex flex-col justify-between">
        <header className="w-full bg-[#09090B] border-b border-[#27272A] px-4 sm:px-6 py-3">
          <div className="w-full max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <BlackHorseLogo
              variant="horizontal"
              brandName={gymConfig?.nombreGym || 'BLACK HORSE'}
              slogan={gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
              logoUrl={gymConfig?.logoUrl}
              primaryColor={gymConfig?.brandPrimary || '#E10600'}
              accentColor={gymConfig?.brandAccent || '#FFFFFF'}
              lightText={true}
              size="sm"
            />
            <nav aria-label="Selector de paneles" className="inline-flex rounded-xl border border-[#27272A] bg-[#18181B] p-1 gap-1 shadow-2xs">
              <a
                href={adminHref}
                onClick={(e) => {
                  e.preventDefault();
                  navigatePanel(adminHref);
                }}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
              >
                Admin
              </a>
              <a
                href={coachHref}
                onClick={(e) => e.preventDefault()}
                className="rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                Coach
              </a>
              <a
                href={portalHref}
                onClick={(e) => {
                  e.preventDefault();
                  navigatePanel(portalHref);
                }}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white transition"
              >
                Portal Socios
              </a>
            </nav>
          </div>
        </header>

        <main className="w-full max-w-md mx-auto my-8 px-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-sm space-y-5">
            <div className="text-center space-y-1.5">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E10600] text-white">
                <Dumbbell className="h-6 w-6" />
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> Portal del Coach (/coach)
              </div>
              <h1 className="text-2xl font-extrabold text-[#0F172A]">Acceso de Entrenadores</h1>
              <p className="text-xs text-slate-500">
                Ingresa tu WhatsApp a 10 dígitos y tu PIN asignado por Admin.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Teléfono (10 dígitos)
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value.replace(/[^\d\s+-]/g, ''))}
                    placeholder="9711000003"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  PIN (4 dígitos)
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-widest font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full rounded-xl bg-neutral-950 text-white py-3 text-sm font-extrabold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
              >
                {isLoggingIn ? 'Validando acceso...' : 'Entrar a mi panel de Coach'}
              </button>
            </form>
          </div>
        </main>

        <footer className="text-center text-xs font-mono font-semibold text-neutral-500">
          Portal Coach · Solo Rutinas y Solicitudes
        </footer>
      </div>
    );
  }

  return (
    <div className="bh-light-shell min-h-screen w-full bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[#27272A] bg-[#09090B] text-white">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BlackHorseLogo
              variant="compact"
              brandName={gymConfig?.nombreGym || 'BLACK HORSE'}
              slogan={gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
              logoUrl={gymConfig?.logoUrl}
              accentColor={gymConfig?.brandAccent || '#E10600'}
              lightText={true}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-extrabold text-white truncate">
                  {coachSession.name}
                </span>
                <span className="rounded-full bg-[#E10600] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                  Coach
                </span>
              </div>
              <div className="text-xs text-zinc-400 truncate">
                {gymConfig?.nombreGym || 'BLACK HORSE'} · {coachSession.specialty || 'Entrenamiento'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#27272A] bg-[#18181B] p-1 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === 'requests' ? 'bg-[#E10600] text-white shadow-xs' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>Mis Solicitudes</span>
                {pendingCount > 0 ? (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] font-extrabold text-[#E10600]">
                    {pendingCount}
                  </span>
                ) : (
                  <span>(0)</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('assign')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === 'assign' ? 'bg-[#E10600] text-white shadow-xs' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Dumbbell className="h-3.5 w-3.5" />
                <span>Asignar Rutinas</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('routines')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  activeTab === 'routines' ? 'bg-[#E10600] text-white shadow-xs' : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Rutinas / Socios</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#18181B] px-3 py-2 text-xs font-bold text-rose-400 hover:bg-zinc-800 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 space-y-5">
        {actionFeedback && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
            {actionFeedback}
          </div>
        )}

        {activeTab === 'requests' ? (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="text-lg font-extrabold text-neutral-950 flex items-center gap-2">
                  Mis Solicitudes
                  {pendingCount > 0 && (
                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-xs font-extrabold text-white">
                      {pendingCount}
                    </span>
                  )}
                </h1>
                <p className="text-xs text-neutral-500">
                  Solicitudes de rutina o Frecuencia 2 enviadas desde /mi-gym asignadas a ti o generales.
                </p>
              </div>
            </div>

            {myRequests.length === 0 ? (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-8 text-center text-sm text-neutral-500">
                No tienes solicitudes registradas aún.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myRequests.map((req) => {
                  const statusStr = String(req.status || req.estado || 'pendiente').toLowerCase();
                  const isPending = statusStr === 'pendiente';
                  const isInProgress = statusStr === 'en_proceso';
                  const matchedMember = membersList.find((m) => m.id === (req.memberId || req.member_id));
                  const phoneDigits = normalizarTelefono(
                    req.member_phone || req.memberPhone || matchedMember?.telefono || ''
                  );
                  const memberName = req.member_name || req.memberNombre || matchedMember?.nombre || 'Socio';
                  const reqType =
                    req.request_type ||
                    req.requestType ||
                    `Frecuencia ${req.frequency || 2} · ${req.muscle || 'Rutina'}`;
                  const notes = req.notes || req.nota || '';
                  const waHref = phoneDigits.length === 10
                    ? `https://wa.me/52${phoneDigits}?text=${encodeURIComponent(
                        `Hola ${memberName}, soy ${coachSession.name}. Recibí tu solicitud "${reqType}" en ${
                          gymConfig?.nombreGym || 'BLACK HORSE'
                        } y ya la estoy revisando.`
                      )}`
                    : '';

                  return (
                    <div
                      key={req.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isPending
                          ? 'border-amber-300 bg-amber-50/40'
                          : isInProgress
                          ? 'border-blue-300 bg-blue-50/40'
                          : 'border-neutral-200 bg-neutral-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-neutral-950 truncate">
                            {memberName}
                          </div>
                          <div className="text-xs font-bold text-neutral-700 mt-0.5">
                            {reqType}
                          </div>
                          {phoneDigits && (
                            <div className="text-xs font-mono text-neutral-500 mt-0.5">
                              Tel. {phoneDigits}
                            </div>
                          )}
                          {notes && (
                            <div className="text-xs text-neutral-600 mt-1 italic">"{notes}"</div>
                          )}
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            isPending
                              ? 'border-red-300 bg-red-50 text-red-700'
                              : isInProgress
                              ? 'border-blue-300 bg-blue-50 text-blue-700'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {statusStr === 'en_proceso' ? 'En proceso' : statusStr}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            WhatsApp al socio
                          </a>
                        )}
                        {statusStr !== 'en_proceso' && statusStr !== 'atendida' && statusStr !== 'aprobada' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRequestStatus(req, 'en_proceso')}
                            className="inline-flex items-center gap-1 rounded-xl border border-blue-300 bg-white px-3 py-1.5 text-xs font-bold text-blue-800 hover:bg-blue-50 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            En proceso
                          </button>
                        )}
                        {statusStr !== 'atendida' && statusStr !== 'aprobada' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRequestStatus(req, 'atendida')}
                            className="inline-flex items-center gap-1 rounded-xl bg-neutral-950 px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Atendida
                          </button>
                        )}
                        {(req.member_id || req.memberId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setAssignMemberId(req.member_id || req.memberId);
                              setActiveTab('assign');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                          >
                            <Dumbbell className="h-3.5 w-3.5" />
                            Asignar Rutina
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'assign' ? (
          <GuidedRoutineBuilder
            mode="coach"
            members={membersList}
            machines={allMachines}
            coaches={[]}
            coachSession={coachSession}
            activeUser={{ nombre: coachSession.name, rol: 'Coach' }}
            memberRoutines={combinedMemberRoutines}
            frequencyRequests={combinedRequests}
            initialMemberId={assignMemberId}
            gymId={gymId}
            theme={theme}
            onSaveMemberRoutine={handleSaveCoachMemberRoutine}
          />
        ) : (
          <div className="space-y-4">
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-extrabold text-neutral-950">Rutinas / Socios</h1>
                  <p className="text-xs text-neutral-500">
                    Busca un socio para revisar su progreso o asignarle rutina con máquinas activas.
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="h-4 w-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Buscar socio por nombre o teléfono..."
                    className="w-full rounded-xl border border-neutral-300 bg-white pl-9 pr-3 py-2 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
                {filteredMembers.map((m) => {
                  const prog = analyzeWorkoutProgressAndStaleSessions({
                    member: m,
                    accessLogs: accessLogsList,
                  });
                  const isSel = selectedMember?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMemberId(m.id)}
                      className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                        isSel
                          ? 'border-neutral-950 bg-neutral-50 ring-1 ring-neutral-950'
                          : 'border-neutral-200 bg-white hover:border-neutral-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-neutral-950 truncate">
                          {m.nombre || m.name}
                        </span>
                        <UserCheck className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {m.objetivo || 'Hipertrofia'} · {m.diasPorSemana || 5}d/sem
                      </div>
                      {prog.daysWithoutProgress >= 1 && (
                        <div className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                          {prog.daysWithoutProgress}{' '}
                          {prog.daysWithoutProgress === 1 ? 'día' : 'días'} sin registrar progreso
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {selectedMemberManualResolved && (
              <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-neutral-950">
                  Rutina actual asignada a {selectedMember?.nombre}: {selectedMemberManualResolved.titulo}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {selectedMemberManualResolved.exercises.map((ex) => (
                    <div
                      key={ex.uid}
                      className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-950 truncate">
                          {ex.ordenFinal}. {ex.ejercicio}
                        </div>
                        <div className="text-neutral-600">
                          {ex.series} × {ex.reps}
                        </div>
                      </div>
                      {ex.enMantenimiento && (
                        <span className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          Equipo en mantenimiento
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <CoachRoutineBuilder
              members={membersList}
              machines={allMachines}
              gymConfig={gymConfig}
              activeUser={{ nombre: coachSession.name, rol: 'Coach' }}
              theme={theme}
              onSaveManualCoachRoutine={(payload) => {
                const ok = onSaveManualCoachRoutine?.({
                  ...payload,
                  authorizedCoachSession: coachSession,
                });
                if (ok && payload.memberId) {
                  setSelectedMemberId(payload.memberId);
                  setActionFeedback('Rutina asignada y guardada correctamente.');
                }
                return ok;
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import MobileOfflineBanner from './MobileOfflineBanner';
import {
  AlertTriangle,
  Award,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Dumbbell,
  ExternalLink,
  FileDown,
  Flame,
  HelpCircle,
  Home,
  KeyRound,
  LogOut,
  Package,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { filterCollectionByGymId } from '../services/gymApi';
import {
  authenticateCoachPortalInSupabase,
  clearMemberCustomWeekFlagInCloud,
  computeCoachTutorialVisibility,
  createCoachRequestInCloud,
  ensureValidUuid,
  fetchCoachRequestsFromCloud,
  fetchCoachesFromCloud,
  fetchGymMachinesFromCloud,
  fetchMemberRoutinesFromCloud,
  fetchMembershipPlansFromCloud,
  fetchProductsFromCloud,
  getSupabaseClient,
  hasActivePortalSupabaseSession,
  isGymSubscriptionBlocked,
  isSupabaseConfigured,
  markMachineRepairedInCloud,
  pullGymDataFromCloud,
  recordPosSaleAtomicInCloud,
  reportMachineFaultInCloud,
  resolveCloudGymFilterId,
  resolveCoachRequestInCloud,
  resolveGymBySlugOrIdFromCloud,
  saveMemberAthleticProfileToCloud,
  signOutPortalSupabaseSession,
  touchCoachFirstLoginInCloud,
  uploadCoachAvatarToStorageAndCloud,
  upsertGymTransactionToCloud,
  upsertMemberRoutineInCloud,
  upsertMemberToCloud,
  upsertProductToCloud,
} from '../services/syncEngine';
import { compressCoachAvatarJpeg } from '../utils/avatarCompress';
import {
  analyzeWorkoutProgressAndStaleSessions,
  computeMemberAttendanceStats,
  normalizeOpeningDays,
} from '../utils/attendanceUtils';
import { getMexicoDateString, normalizeText } from '../utils/memberEnrich';
import { resolveManualCoachRoutine } from '../utils/routineEngine';
import {
  buildMonthlyRoutinePdfData,
  buildWeeklyRoutineTextWhatsApp,
  downloadWeeklyRoutinePdf,
} from '../utils/routinePdf';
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
import { resolveTenantBrandName } from '../utils/brandUtils';
import {
  DISCIPLINE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  resolveMemberFallbackRoutine,
  resolveSafeAthleticProfile,
} from '../utils/workoutEngine';

export default function CoachPortalPage({
  gymState,
  tenantSlug = 'default',
  theme,
  onSaveManualCoachRoutine,
  onSaveMemberRoutine,
  onResolveFrequencyRequest,
  onRemoteSyncPatch,
  initialCoachSession = null,
  hasMemberRole = false,
  onSwitchToMemberView = null,
  onExternalLogout = null,
  onCoachSessionUpdated = null,
}) {
  const gymConfig = gymState?.gymConfig || {};
  const gymId = gymConfig?.gym_id || DEFAULT_GYM_ID;

  const [coachSession, setCoachSession] = useState(() => initialCoachSession || loadCoachSession());
  useEffect(() => {
    if (initialCoachSession && (!coachSession || coachSession.id !== initialCoachSession.id)) {
      setCoachSession(initialCoachSession);
    }
  }, [initialCoachSession]);
  const [phoneInput, setPhoneInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const rawStaffRole = String(coachSession?.role_type || 'coach').trim().toLowerCase();
  const staffRoleType =
    rawStaffRole === 'admin'
      ? 'admin'
      : rawStaffRole === 'receptionist' || rawStaffRole === 'recepcionista'
      ? 'receptionist'
      : 'coach';
  const isCoachRoleType = staffRoleType === 'coach';
  const canSellPos = Boolean(
    coachSession?.can_sell_pos ?? (staffRoleType === 'receptionist' || staffRoleType === 'admin')
  );
  const canManageStock = Boolean(coachSession?.can_manage_stock ?? staffRoleType === 'admin');
  const hasPosOrStockAccess = canSellPos || canManageStock || staffRoleType === 'receptionist';

  const [activeTab, setActiveTab] = useState(() => (isCoachRoleType ? 'requests' : 'pos')); // 'requests' | 'assign' | 'routines' | 'pos' | 'machines'
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [assignMemberId, setAssignMemberId] = useState('');
  const [remoteRequests, setRemoteRequests] = useState([]);
  const [remoteMembers, setRemoteMembers] = useState([]);
  const [remoteLogs, setRemoteLogs] = useState([]);
  const [remoteMachines, setRemoteMachines] = useState([]);
  const [remoteMemberRoutines, setRemoteMemberRoutines] = useState([]);
  const [remoteProducts, setRemoteProducts] = useState([]);
  const [remotePlans, setRemotePlans] = useState([]);
  const [actionFeedback, setActionFeedback] = useState('');
  // Estados para Caja / Stock Staff Móvil
  const [posMemberSearch, setPosMemberSearch] = useState('');
  const [posSelectedMemberId, setPosSelectedMemberId] = useState('');
  const [posSelectedPlanName, setPosSelectedPlanName] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Efectivo');
  const [posCart, setPosCart] = useState([]);
  const [posBusy, setPosBusy] = useState(false);
  const [posNotice, setPosNotice] = useState('');
  const [stockDrafts, setStockDrafts] = useState({});
  const [showTutorialButton, setShowTutorialButton] = useState(() =>
    computeCoachTutorialVisibility(coachSession?.first_login_at).showTutorialButton
  );
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);

  // Reportar falla de máquina (solo Coach)
  const [reportMachineId, setReportMachineId] = useState('');
  const [reportSeverity, setReportSeverity] = useState('Mantenimiento preventivo');
  const [reportIssueNote, setReportIssueNote] = useState('');
  const [isSubmittingFault, setIsSubmittingFault] = useState(false);
  const [faultSuccessMsg, setFaultSuccessMsg] = useState('');
  const [faultErrorMsg, setFaultErrorMsg] = useState('');

  const coachAvatarInputRef = useRef(null);
  const [isUploadingCoachAvatar, setIsUploadingCoachAvatar] = useState(false);
  const [coachAvatarMsg, setCoachAvatarMsg] = useState('');
  const [showCoachProfileMenu, setShowCoachProfileMenu] = useState(false);
  const [remoteGymRecord, setRemoteGymRecord] = useState(null);
  const [alumnosSubTab, setAlumnosSubTab] = useState('mine'); // 'mine' | 'all'
  const [machineSearchQuery, setMachineSearchQuery] = useState('');
  const [invitingMemberId, setInvitingMemberId] = useState('');
  const [repairingMachineId, setRepairingMachineId] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;
    let active = true;
    resolveGymBySlugOrIdFromCloud(tenantSlug || gymId)
      .then((res) => {
        if (active && res?.found && res.gym) {
          setRemoteGymRecord(res.gym);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tenantSlug, gymId]);

  useEffect(() => {
    if (!coachSession?.id) return undefined;
    let active = true;
    touchCoachFirstLoginInCloud(coachSession, gymId).then((res) => {
      if (active) {
        setShowTutorialButton(Boolean(res.showTutorialButton));
      }
    });
    return () => {
      active = false;
    };
  }, [coachSession?.id, coachSession?.first_login_at, gymId]);

  useEffect(() => {
    if (!isSupabaseConfigured() || !coachSession?.id) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.sessionStorage?.getItem('bh_coach_jwt_reauth_prompted') === '1'
    ) {
      return undefined;
    }
    let active = true;
    hasActivePortalSupabaseSession()
      .then((hasJwt) => {
        if (!active || hasJwt) return;
        try {
          window.sessionStorage?.setItem('bh_coach_jwt_reauth_prompted', '1');
        } catch {
          // ignore sessionStorage errors
        }
        const savedPhone = String(coachSession?.phone || coachSession?.telefono || '').trim();
        if (savedPhone) {
          setPhoneInput(savedPhone);
        }
        setAuthError('Actualizamos la seguridad de tu cuenta. Confirma tu PIN de 4 dígitos para continuar.');
        clearCoachSession();
        setCoachSession(null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coachSession?.id]);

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
      const key = r.is_general
        ? `GENERAL::${r.id || r.title || ''}`
        : String(r.id || `MEM:${r.member_id || ''}`);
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
      fetchProductsFromCloud(gymId),
      fetchMembershipPlansFromCloud(gymId),
    ]).then(([reqRes, machinesRes, routinesRes, pullRes, prodRes, plansRes]) => {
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
      if (prodRes?.ok && Array.isArray(prodRes.products)) {
        setRemoteProducts(prodRes.products);
      }
      if (plansRes?.ok && Array.isArray(plansRes.plans)) {
        setRemotePlans(plansRes.plans.filter((p) => p.active !== false));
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

  useEffect(() => {
    if (!coachSession?.id || !isSupabaseConfigured()) return undefined;
    const client = getSupabaseClient();
    if (!client) return undefined;
    let active = true;
    const effectiveGymId = resolveCloudGymFilterId(gymId);
    const gymFilter = `gym_id=eq.${effectiveGymId}`;
    const channelName = `coach-realtime-${gymId || 'default'}`;

    const channel = client
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'coach_requests', filter: gymFilter },
        () => {
          fetchCoachRequestsFromCloud(gymId)
            .then((reqRes) => {
              if (active && reqRes?.ok && Array.isArray(reqRes.requests)) {
                setRemoteRequests(reqRes.requests);
              }
            })
            .catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'member_routines', filter: gymFilter },
        () => {
          fetchMemberRoutinesFromCloud(gymId)
            .then((routinesRes) => {
              if (active && routinesRes?.ok && Array.isArray(routinesRes.routines)) {
                setRemoteMemberRoutines(routinesRes.routines);
              }
            })
            .catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: gymFilter },
        () => {
          pullGymDataFromCloud(gymId, { slug: tenantSlug })
            .then((pullRes) => {
              if (active && pullRes?.ok && Array.isArray(pullRes.members)) {
                setRemoteMembers(pullRes.members);
              }
            })
            .catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gym_machines', filter: gymFilter },
        () => {
          fetchGymMachinesFromCloud(gymId)
            .then((machinesRes) => {
              if (active && machinesRes?.ok && Array.isArray(machinesRes.machines)) {
                setRemoteMachines(machinesRes.machines);
              }
            })
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      active = false;
      try {
        client.removeChannel(channel);
      } catch {
        // ignore channel cleanup error
      }
    };
  }, [coachSession?.id, gymId]);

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
    const coachNameNorm = normalizeText(coachSession.name || '');
    return combinedRequests.filter((r) => {
      if (String(r?.direction || 'member_to_coach') === 'coach_to_member') return false;
      const targetId = String(r.coach_id || r.coachId || '').trim();
      const targetName = normalizeText(r.coach_name || r.coachName || r.coachAsignado || '');
      if (!targetId && (!targetName || targetName === 'coach general')) return true;
      if (targetId && targetId === coachSession.id) return true;
      if (
        coachNameNorm &&
        targetName &&
        (targetName === coachNameNorm ||
          targetName.includes(coachNameNorm) ||
          coachNameNorm.includes(targetName))
      ) {
        return true;
      }
      return false;
    });
  }, [combinedRequests, coachSession]);

  const sentPendingInvitationsByMemberId = useMemo(() => {
    const map = new Map();
    combinedRequests.forEach((r) => {
      if (String(r?.direction || '') !== 'coach_to_member') return;
      const st = String(r?.status || r?.estado || 'pendiente').toLowerCase();
      if (st !== 'pendiente' && st !== 'pending') return;
      const mid = String(r?.member_id || r?.memberId || '').trim();
      if (mid && !map.has(mid)) {
        map.set(mid, r);
      }
    });
    return map;
  }, [combinedRequests]);

  const pendingRequests = useMemo(
    () =>
      myRequests.filter((r) => {
        const st = String(r.status || r.estado || 'pendiente').toLowerCase();
        return st === 'pendiente' || st === 'pending';
      }),
    [myRequests]
  );

  const attendedRequests = useMemo(
    () =>
      myRequests.filter((r) => {
        const st = String(r.status || r.estado || 'pendiente').toLowerCase();
        return st !== 'pendiente' && st !== 'pending';
      }),
    [myRequests]
  );

  const pendingCount = pendingRequests.length;

  const coachAssignedRoutinesCount = useMemo(() => {
    if (!coachSession?.name) return 0;
    const coachNameNorm = normalizeText(coachSession.name);
    return combinedMemberRoutines.filter((r) =>
      normalizeText(r.assigned_by_name || '').includes(coachNameNorm)
    ).length;
  }, [combinedMemberRoutines, coachSession?.name]);

  const matchingCoachMember = useMemo(() => {
    if (!coachSession?.name) return null;
    const coachPhone = normalizarTelefono(coachSession.phone || '');
    const coachNameNorm = normalizeText(coachSession.name || '');
    return (
      membersList.find((m) => {
        const mPhone = normalizarTelefono(m.telefono || m.phone || '');
        const mName = normalizeText(m.nombre || m.name || '');
        return (
          (coachPhone && mPhone && coachPhone === mPhone) ||
          (coachNameNorm && mName && (mName === coachNameNorm || mName.includes(coachNameNorm)))
        );
      }) || null
    );
  }, [membersList, coachSession]);

  const coachMemberStats = useMemo(() => {
    if (!matchingCoachMember) return null;
    return computeMemberAttendanceStats({
      member: matchingCoachMember,
      accessLogs: accessLogsList,
      diasApertura: normalizeOpeningDays(gymConfig?.diasApertura),
    });
  }, [matchingCoachMember, accessLogsList, gymConfig?.diasApertura]);

  const myCoachStudentsList = useMemo(() => {
    if (!coachSession?.id) return [];
    const cid = String(coachSession.id).trim();
    return membersList.filter((m) => String(m?.coach_id || '').trim() === cid);
  }, [membersList, coachSession?.id]);

  const filteredMembers = useMemo(() => {
    const pool = alumnosSubTab === 'mine' ? myCoachStudentsList : membersList;
    const q = String(memberSearch || '').trim().toLowerCase();
    if (!q) return pool.slice(0, 60);
    return pool
      .filter((m) =>
        `${m.nombre || ''} ${m.name || ''} ${m.id || ''} ${m.telefono || ''} ${m.phone || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 60);
  }, [alumnosSubTab, myCoachStudentsList, membersList, memberSearch]);

  const selectedMember = useMemo(
    () => membersList.find((m) => m.id === selectedMemberId) || null,
    [membersList, selectedMemberId]
  );

  const [coachMemberGender, setCoachMemberGender] = useState('hombre');
  const [coachMemberExpLevel, setCoachMemberExpLevel] = useState('intermediate');
  const [coachMemberDiscipline, setCoachMemberDiscipline] = useState('bodybuilding');
  const [coachMemberSubGoal, setCoachMemberSubGoal] = useState('hypertrophy');
  const [isSavingCoachMemberProfile, setIsSavingCoachMemberProfile] = useState(false);
  const [coachMemberProfileMsg, setCoachMemberProfileMsg] = useState('');

  useEffect(() => {
    if (!selectedMember?.id) return;
    const prof = resolveSafeAthleticProfile(selectedMember);
    setCoachMemberGender(
      /mujer|fem|^\s*f\s*$/i.test(String(selectedMember?.gender || selectedMember?.sexo || ''))
        ? 'mujer'
        : 'hombre'
    );
    setCoachMemberExpLevel(prof.experienceLevel);
    setCoachMemberDiscipline(prof.discipline);
    setCoachMemberSubGoal(prof.subGoal);
    setCoachMemberProfileMsg('');
  }, [
    selectedMember?.id,
    selectedMember?.gender,
    selectedMember?.sexo,
    selectedMember?.experience_level,
    selectedMember?.nivel,
    selectedMember?.discipline,
    selectedMember?.sub_goal,
    selectedMember?.objetivo,
  ]);

  const reportableMachines = useMemo(
    () =>
      allMachines.filter(
        (m) => String(m?.equipment_type || '').trim().toLowerCase() !== 'mobiliario'
      ),
    [allMachines]
  );

  const selectedReportMachine = useMemo(
    () =>
      reportableMachines.find((m) => m.id === reportMachineId) || reportableMachines[0] || null,
    [reportableMachines, reportMachineId]
  );

  const reportedMachinesActive = useMemo(
    () =>
      reportableMachines.filter(
        (m) =>
          m?.is_active === false ||
          /mantenimiento|fuera de servicio/i.test(String(m?.status || '')) ||
          Boolean(String(m?.issue_note || '').trim())
      ),
    [reportableMachines]
  );

  const todayISO = getMexicoDateString();

  const todayFloorActivity = useMemo(() => {
    const todayLogs = (accessLogsList || [])
      .filter((l) => {
        if (!l || l.permitido === false) return false;
        if (l.tipo && String(l.tipo).toLowerCase() !== 'entrada') return false;
        const logDate =
          String(l.fecha || '').slice(0, 10) ||
          (l.created_at || l.timestamp
            ? getMexicoDateString(l.created_at || l.timestamp)
            : '');
        return logDate === todayISO;
      })
      .sort((a, b) =>
        String(b.created_at || b.timestamp || b.hora || '').localeCompare(
          String(a.created_at || a.timestamp || a.hora || '')
        )
      );

    const unique = [];
    const seenKeys = new Set();

    for (const log of todayLogs) {
      const logMemId = String(log.memberId || log.member_id || '').trim();
      const logNameNorm = normalizeText(log.nombre || log.member_name || '');
      const dedupeKey = logMemId || logNameNorm;
      if (!dedupeKey || seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const matchedMember =
        membersList.find((m) => {
          if (!m) return false;
          if (logMemId && String(m.id || '').trim() === logMemId) return true;
          return logNameNorm && normalizeText(m.nombre || m.name || '') === logNameNorm;
        }) || null;

      const displayName = String(
        matchedMember?.nombre || matchedMember?.name || log.nombre || log.member_name || 'Socio'
      ).trim();
      const nameParts = displayName.split(/\s+/).filter(Boolean);
      const initials =
        nameParts.length >= 2
          ? `${nameParts[0][0] || ''}${nameParts[1][0] || ''}`.toUpperCase()
          : displayName.slice(0, 2).toUpperCase() || 'SO';
      const photoUrl = String(
        matchedMember?.photo_url || matchedMember?.fotoUrl || ''
      ).trim();
      const timeRaw = String(log.hora || '').trim();

      unique.push({
        key: log.id || dedupeKey,
        memberId: matchedMember?.id || logMemId,
        displayName,
        initials,
        photoUrl,
        hora: timeRaw,
      });

      if (unique.length >= 5) break;
    }

    return unique;
  }, [accessLogsList, membersList, todayISO]);

  const selectedMemberCloudRoutine = useMemo(() => {
    if (!selectedMember?.id) return null;
    const personal = combinedMemberRoutines.find(
      (r) => !r.is_general && String(r.member_id || '') === String(selectedMember.id)
    );
    if (personal) return personal;
    return resolveMemberFallbackRoutine({
      member: selectedMember,
      routines: combinedMemberRoutines,
    });
  }, [combinedMemberRoutines, selectedMember]);

  const selectedMemberExportBundle = useMemo(() => {
    if (!selectedMember) return null;
    const customDays =
      selectedMemberCloudRoutine && Array.isArray(selectedMemberCloudRoutine.days)
        ? selectedMemberCloudRoutine.days
        : null;
    const planData = buildMonthlyRoutinePdfData({
      machines: allMachines,
      member: selectedMember,
      gymConfig,
      goal: selectedMemberCloudRoutine?.goal || selectedMember.objetivo || 'Hipertrofia',
      methodology: selectedMemberCloudRoutine?.methodology || 'Plan Personalizado',
      daysPerWeek:
        selectedMemberCloudRoutine?.days_per_week ||
        customDays?.length ||
        selectedMember.diasPorSemana ||
        5,
      coachNombre:
        selectedMemberCloudRoutine?.assigned_by_name ||
        coachSession?.name ||
        `Coach ${resolveTenantBrandName(gymConfig?.nombreGym, gymState?.gymConfig?.nombreGym)}`,
      customDays,
    });
    const waBundle = buildWeeklyRoutineTextWhatsApp({
      planData,
      member: selectedMember,
    });
    return { planData, waBundle };
  }, [selectedMember, selectedMemberCloudRoutine, allMachines, gymConfig, coachSession?.name]);

  const handleSubmitMachineFault = async (e) => {
    e.preventDefault();
    if (isSubmittingFault || !selectedReportMachine) return;
    setFaultErrorMsg('');
    setFaultSuccessMsg('');
    const cleanNote = String(reportIssueNote || '').trim();
    if (cleanNote.length < 4) {
      setFaultErrorMsg('Describe brevemente qué falla presenta el equipo.');
      return;
    }

    setIsSubmittingFault(true);
    try {
      const res = await reportMachineFaultInCloud({
        machine: selectedReportMachine,
        severity: reportSeverity,
        issueNote: cleanNote,
        coachName: coachSession?.name || 'Coach',
        gymId,
      });
      if (res?.machine) {
        setRemoteMachines((prev) => {
          const baseList = prev.length > 0 ? prev : allMachines;
          return baseList.map((m) => (m.id === res.machine.id ? res.machine : m));
        });
      }
      setReportIssueNote('');
      setFaultSuccessMsg(
        res?.message || 'Falla reportada correctamente a Atención Inmediata de Admin.'
      );
    } catch (err) {
      setFaultErrorMsg(err?.message || 'No se pudo enviar el reporte de máquina.');
    } finally {
      setIsSubmittingFault(false);
    }
  };

  const handleSaveSelectedMemberAthletic = async () => {
    if (!selectedMember?.id || isSavingCoachMemberProfile) return;
    setIsSavingCoachMemberProfile(true);
    setCoachMemberProfileMsg('');
    try {
      const res = await saveMemberAthleticProfileToCloud({
        memberId: selectedMember.id,
        gymId: selectedMember.gym_id || gymId,
        gender: coachMemberGender === 'mujer' ? 'mujer' : 'hombre',
        experience_level: coachMemberExpLevel,
        discipline: coachMemberDiscipline,
        sub_goal: coachMemberSubGoal,
        coach_id: coachSession?.id || undefined,
      });
      if (!res?.ok) {
        setCoachMemberProfileMsg(res?.message || 'No se pudo actualizar el perfil del alumno.');
        return;
      }
      if (res.updatedMember) {
        setRemoteMembers((prev) => {
          const baseList = prev.length > 0 ? prev : membersList;
          return baseList.map((m) =>
            m.id === selectedMember.id ? { ...m, ...res.updatedMember } : m
          );
        });
      }
      setCoachMemberProfileMsg('✓ Enfoque, nivel y objetivo actualizados en la nube.');
    } catch (err) {
      setCoachMemberProfileMsg(err?.message || 'Error al guardar perfil del alumno.');
    } finally {
      setIsSavingCoachMemberProfile(false);
    }
  };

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
        matchedCoach = localCoaches.find((c) => {
          const cPhone = normalizarTelefono(c.phone || '');
          const cPin = String(c.pin || '').replace(/\D/g, '').slice(0, 4);
          return (
            c.is_active !== false &&
            cPhone === cleanPhone &&
            (cPin === cleanPin || cPhone.slice(-4) === cleanPin)
          );
        });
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
    signOutPortalSupabaseSession().catch(() => {});
    clearCoachSession();
    setCoachSession(null);
    setActionFeedback('');
    onExternalLogout?.();
  };

  const handleCoachAvatarSelect = async (file) => {
    if (!file || !coachSession?.id || isUploadingCoachAvatar) return;
    setIsUploadingCoachAvatar(true);
    setCoachAvatarMsg('');
    try {
      const compressedBlob = await compressCoachAvatarJpeg(file, {
        maxDim: 500,
        initialQuality: 0.8,
        maxBytes: 100 * 1024,
      });
      const res = await uploadCoachAvatarToStorageAndCloud({
        blobOrFile: compressedBlob,
        coachId: coachSession.id,
        coachName: coachSession.name || '',
        gymId: coachSession.gym_id || gymId || 'default',
      });
      if (!res?.ok || !(res.photoUrl || res.avatarUrl)) {
        setCoachAvatarMsg(res?.message || 'No se pudo subir la foto de perfil.');
        return;
      }

      const resolvedPhotoUrl = res.photoUrl || res.avatarUrl;
      const updatedSession = saveCoachSession({
        ...coachSession,
        ...(res.coach || {}),
        photo_url: resolvedPhotoUrl,
        avatar_url: resolvedPhotoUrl,
      });
      setCoachSession(updatedSession);
      onCoachSessionUpdated?.(updatedSession);
      setCoachAvatarMsg('Foto actualizada ✓');
      setTimeout(() => setCoachAvatarMsg(''), 3500);
    } catch (err) {
      setCoachAvatarMsg(err?.message || 'Error al procesar o subir la foto.');
    } finally {
      setIsUploadingCoachAvatar(false);
    }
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

  const handleInviteMember = async (targetMember) => {
    if (!targetMember?.id || !coachSession?.id || invitingMemberId) return;
    setInvitingMemberId(targetMember.id);
    setActionFeedback('');
    try {
      const res = await createCoachRequestInCloud({
        gymId,
        memberId: targetMember.id,
        memberName: targetMember.nombre || targetMember.name || 'Socio',
        memberPhone: targetMember.telefono || targetMember.phone || '',
        coachId: coachSession.id,
        coachName: coachSession.name || 'Coach',
        requestType: 'Invitación de Coach',
        notes: `Coach ${coachSession.name || ''} quiere gestionar tus rutinas.`,
        direction: 'coach_to_member',
      });
      if (res?.ok && res.request) {
        setRemoteRequests((prev) => [res.request, ...prev.filter((r) => r.id !== res.request.id)]);
        setActionFeedback(
          `✓ Invitación enviada a ${targetMember.nombre || targetMember.name}.`
        );
      } else {
        setActionFeedback(res?.message || 'No se pudo enviar la invitación.');
      }
    } finally {
      setInvitingMemberId('');
    }
  };

  const handleMarkMachineOperational = async (machineObj) => {
    if (!machineObj?.id || repairingMachineId) return;
    setRepairingMachineId(machineObj.id);
    setFaultErrorMsg('');
    setFaultSuccessMsg('');
    try {
      const res = await markMachineRepairedInCloud({ machine: machineObj, gymId });
      if (res?.machine) {
        setRemoteMachines((prev) => {
          const baseList = prev.length > 0 ? prev : allMachines;
          return baseList.map((m) => (m.id === res.machine.id ? res.machine : m));
        });
      }
      setFaultSuccessMsg(
        `✓ "${machineObj.name || machineObj.nombre}" marcada como operativa.`
      );
    } catch (err) {
      setFaultErrorMsg(err?.message || 'No se pudo actualizar la máquina.');
    } finally {
      setRepairingMachineId('');
    }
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

    const isCoachPersonalSave =
      !payload?.is_general &&
      Boolean(payload?.member_id) &&
      String(payload?.last_modified_by || '').trim().toLowerCase() !== 'member';

    if (onSaveMemberRoutine) {
      const res = await onSaveMemberRoutine(payload, options);
      if (res?.routine) {
        setRemoteMemberRoutines((prev) => {
          const nextId = String(res.routine.id || '').trim();
          const filtered = prev.filter((r) => {
            if (!r) return false;
            if (nextId && r.id) return String(r.id) !== nextId;
            if (res.routine.is_general) return true;
            return r.is_general || String(r.member_id || '') !== String(res.routine.member_id || '');
          });
          return [res.routine, ...filtered];
        });
        if (isCoachPersonalSave) {
          setRemoteMembers((prev) =>
            (prev || []).map((m) =>
              String(m?.id || '') === String(payload.member_id)
                ? {
                    ...m,
                    routine: {
                      ...(m?.routine && typeof m.routine === 'object' ? m.routine : {}),
                      useCustomWeek: false,
                      manualCoachRoutine: false,
                    },
                  }
                : m
            )
          );
        }
      }
      if (res?.ok !== false) {
        setActionFeedback(res?.message || 'Rutina guardada correctamente.');
      }
      return res;
    }

    const savedRow = {
      ...payload,
      id: payload.id || '',
      gym_id: gymId,
      updated_at: new Date().toISOString(),
    };
    if (isSupabaseConfigured()) {
      const cloudRes = await upsertMemberRoutineInCloud(savedRow, gymId);
      if (cloudRes?.ok && cloudRes.routine) {
        setRemoteMemberRoutines((prev) => {
          const nextId = String(cloudRes.routine.id || '').trim();
          const filtered = prev.filter((r) => {
            if (!r) return false;
            if (nextId && r.id) return String(r.id) !== nextId;
            if (cloudRes.routine.is_general) return true;
            return (
              r.is_general ||
              String(r.member_id || '') !== String(cloudRes.routine.member_id || '')
            );
          });
          return [cloudRes.routine, ...filtered];
        });
        if (isCoachPersonalSave) {
          try {
            const currentTarget = membersList.find(
              (m) => String(m?.id || '') === String(payload.member_id)
            );
            const clearedRes = await clearMemberCustomWeekFlagInCloud({
              memberId: String(payload.member_id),
              gymId,
              existingRoutine: currentTarget?.routine || null,
            });
            setRemoteMembers((prev) =>
              (prev || []).map((m) =>
                String(m?.id || '') === String(payload.member_id)
                  ? { ...m, routine: clearedRes.routine }
                  : m
              )
            );
          } catch {
            // non-blocking: Realtime en /mi-gym también apaga useCustomWeek si RLS impide update directo
          }
        }
      }
      if (resolveIds.length > 0 && cloudRes.ok) {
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
    return { ok: false, message: 'Sin conexión a Supabase para guardar la rutina.' };
  };

  const findMemberForRequest = (req) => {
    if (!req) return null;
    const reqId = String(req.member_id || req.memberId || '').trim().toUpperCase();
    const reqPhone = normalizarTelefono(req.member_phone || req.memberPhone || '');
    const reqNameNorm = normalizeText(req.member_name || req.memberNombre || '');
    return (
      membersList.find((m) => {
        if (!m) return false;
        if (reqId) {
          const mId = String(m.id || '').trim().toUpperCase();
          const mCode = String(m.codigo || '').trim().toUpperCase();
          const mFp = String(m.fingerprint_id || m.huellaId || '').trim().toUpperCase();
          if (mId === reqId || (mCode && mCode === reqId) || (mFp && mFp !== 'ACTIVA' && mFp === reqId)) {
            return true;
          }
        }
        if (reqPhone.length === 10 && normalizarTelefono(m.telefono || m.phone || '') === reqPhone) {
          return true;
        }
        if (reqNameNorm && normalizeText(m.nombre || m.name || '') === reqNameNorm) {
          return true;
        }
        return false;
      }) || null
    );
  };

  const effectiveProducts = useMemo(() => {
    const base = filterCollectionByGymId(gymState?.products || [], gymId);
    const list = remoteProducts.length > 0 ? remoteProducts : base;
    return list.filter((p) => p && p.is_active !== false && p.activo !== false);
  }, [remoteProducts, gymState?.products, gymId]);

  const effectivePlans = useMemo(() => {
    if (remotePlans.length > 0) return remotePlans;
    return [
      { id: 'Mensualidad', name: 'Mensualidad', price: 750, duration_days: 30 },
      { id: 'Mensualidad Estudiante', name: 'Mensualidad Estudiante', price: 650, duration_days: 30 },
      { id: 'Quincena', name: 'Quincena', price: 420, duration_days: 15 },
      { id: 'Semana', name: 'Semana', price: 250, duration_days: 7 },
      { id: 'Visita / Día', name: 'Visita / Día', price: 90, duration_days: 1 },
    ];
  }, [remotePlans]);

  const activePosPlan = useMemo(
    () => effectivePlans.find((p) => p.name === posSelectedPlanName) || effectivePlans[0],
    [effectivePlans, posSelectedPlanName]
  );

  const posFilteredMembers = useMemo(() => {
    const q = normalizeText(posMemberSearch);
    if (!q) return membersList.slice(0, 10);
    return membersList
      .filter((m) =>
        normalizeText(`${m.nombre || m.name || ''} ${m.id || ''} ${m.telefono || m.phone || ''}`).includes(q)
      )
      .slice(0, 10);
  }, [membersList, posMemberSearch]);

  const posSelectedMember = useMemo(
    () => membersList.find((m) => m.id === posSelectedMemberId) || null,
    [membersList, posSelectedMemberId]
  );

  const handleStaffChargeMembership = async () => {
    if (!canSellPos || posBusy || !posSelectedMember || !activePosPlan) return;
    setPosBusy(true);
    setPosNotice('');
    try {
      const daysToAdd = Math.max(1, Number(activePosPlan.duration_days) || 30);
      const todayMx = getMexicoDateString();
      const baseDateStr =
        posSelectedMember.expiry_date &&
        /^\d{4}-\d{2}-\d{2}/.test(String(posSelectedMember.expiry_date)) &&
        String(posSelectedMember.expiry_date).slice(0, 10) > todayMx
          ? String(posSelectedMember.expiry_date).slice(0, 10)
          : todayMx;
      const baseD = new Date(`${baseDateStr}T12:00:00Z`);
      baseD.setUTCDate(baseD.getUTCDate() + daysToAdd);
      const nextExpiry = baseD.toISOString().slice(0, 10);

      const updatedMember = {
        ...posSelectedMember,
        plan: activePosPlan.name,
        tarifaHabitual: activePosPlan.name,
        expiry_date: nextExpiry,
        fechaVencimiento: nextExpiry,
        status: 'active',
        estado: 'Activo',
      };

      const mRes = await upsertMemberToCloud(updatedMember, { gymConfig });
      if (!mRes.ok) {
        setPosNotice(`Error actualizando membresía: ${mRes.message}`);
        return;
      }
      const txRes = await upsertGymTransactionToCloud({
        gym_id: gymId,
        type: 'membership',
        concept: `Membresía ${activePosPlan.name} (${coachSession?.name || 'Staff'}) - ${posSelectedMember.nombre || posSelectedMember.name}`,
        amount: Number(activePosPlan.price) || 0,
        payment_method: posPaymentMethod,
        member_id: posSelectedMember.id,
        member_name: posSelectedMember.nombre || posSelectedMember.name || 'Socio',
        collected_by_name: coachSession?.name || coachSession?.nombre || 'Staff',
        collected_by_role: staffRoleType === 'receptionist' ? 'receptionist' : 'coach',
      });
      if (!txRes.ok) {
        setPosNotice(`Membresía actualizada pero error registrando cobro: ${txRes.message}`);
        return;
      }
      setRemoteMembers((prev) =>
        prev.map((m) => (m.id === posSelectedMember.id ? { ...m, ...updatedMember } : m))
      );
      setPosNotice(
        `✅ Cobro registrado en gym_transactions: ${posSelectedMember.nombre || posSelectedMember.name} · ${activePosPlan.name} hasta ${nextExpiry}`
      );
    } finally {
      setPosBusy(false);
    }
  };

  const handleStaffAddPosCart = (product) => {
    setPosCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        const nextQty = Math.min(Number(product.stock) || 1, existing.qty + 1);
        return prev.map((i) => (i.id === product.id ? { ...i, qty: nextQty } : i));
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const handleStaffCompletePosSale = async () => {
    if (!canSellPos || posBusy || posCart.length === 0) return;
    setPosBusy(true);
    setPosNotice('');
    try {
      const total = posCart.reduce(
        (acc, it) => acc + (Number(it.precioMXN) || 0) * (Number(it.qty) || 1),
        0
      );
      const concept = posCart.map((it) => `${it.qty}x ${it.nombre}`).join(', ');
      const txId = ensureValidUuid();
      const txRes = await recordPosSaleAtomicInCloud({
        id: txId,
        gym_id: gymId,
        type: 'pos',
        concept: `POS Móvil (${coachSession?.name || 'Staff'}): ${concept}`,
        amount: total,
        payment_method: posPaymentMethod,
        member_id: posSelectedMember?.id || null,
        member_name: posSelectedMember?.nombre || posSelectedMember?.name || null,
        collected_by_name: coachSession?.name || coachSession?.nombre || 'Staff',
        collected_by_role: staffRoleType === 'receptionist' ? 'receptionist' : 'coach',
        items: posCart,
      });
      if (!txRes.ok) {
        setPosNotice(`Error registrando venta en gym_transactions: ${txRes.message}`);
        return;
      }
      const freshProds = await fetchProductsFromCloud(gymId);
      if (freshProds?.ok) setRemoteProducts(freshProds.products);
      setPosCart([]);
      setPosNotice(`✅ Venta registrada ($${total} MXN) y stock actualizado en Supabase.`);
    } finally {
      setPosBusy(false);
    }
  };

  const handleStaffSaveStock = async (prod) => {
    if (!canManageStock || posBusy) return;
    const nextStock = Math.max(0, Math.round(Number(stockDrafts[prod.id] ?? prod.stock ?? 0)));
    setPosBusy(true);
    setPosNotice('');
    try {
      const res = await upsertProductToCloud({ ...prod, stock: nextStock }, gymId);
      if (!res.ok) {
        setPosNotice(`Error actualizando stock: ${res.message}`);
        return;
      }
      setRemoteProducts((prev) =>
        prev.map((p) => (p.id === prod.id ? { ...p, stock: nextStock } : p))
      );
      setPosNotice(`✅ Stock de ${prod.nombre} actualizado a ${nextStock}.`);
    } finally {
      setPosBusy(false);
    }
  };

  const navigatePanel = (targetPath) => {
    if (typeof window !== 'undefined') {
      window.location.href = targetPath;
    }
  };

  const activeCoachGymRecord = (gymState?.gyms || []).find(
    (g) => g.gym_id === gymId || (g.slug && g.slug === tenantSlug)
  );
  const isCoachGymBlocked = Boolean(
    isGymSubscriptionBlocked(remoteGymRecord) ||
      isGymSubscriptionBlocked(gymConfig) ||
      isGymSubscriptionBlocked(activeCoachGymRecord)
  );

  if (isCoachGymBlocked) {
    const blockedGymName = resolveTenantBrandName(
      remoteGymRecord?.nombreGym || gymConfig?.nombreGym,
      gymState?.gymConfig?.nombreGym
    );
    return (
      <div className="min-h-screen w-full bg-[#050507] text-white flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl border border-red-500/35 bg-[#0e0f14] p-6 sm:p-8 text-center space-y-4 shadow-2xl">
          <div className="flex justify-center">
            <BlackHorseLogo
              variant="horizontal"
              brandName={blockedGymName}
              slogan={gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
              logoUrl={gymConfig?.logoUrl || gymConfig?.logoMobileUrl || ''}
              accentColor={gymConfig?.brandAccent || '#E10600'}
              lightText={true}
              size="md"
            />
          </div>
          <h1 className="text-xl font-extrabold text-red-300">
            Suscripción suspendida o vencida · Contacta a soporte
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            El panel de coaches para <strong className="text-white">{blockedGymName}</strong> se encuentra temporalmente
            suspendido. Comunícate con la administración de la plataforma.
          </p>
          {coachSession && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/15 cursor-pointer"
            >
              Cerrar sesión
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!coachSession) {
    const adminHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/admin` : '/admin';
    const portalHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/mi-gym` : '/mi-gym';
    const coachHref = tenantSlug && tenantSlug !== 'default' ? `/gym/${tenantSlug}/coach` : '/coach';

    return (
      <div className="min-h-screen w-full bg-[#050507] text-white flex flex-col justify-between">
        <MobileOfflineBanner />
        <header className="w-full bg-[#09090B]/90 backdrop-blur-xl border-b border-white/10 px-4 sm:px-6 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="w-full max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <BlackHorseLogo
              variant="horizontal"
              brandName={gymConfig?.nombreGym || 'BLACK HORSE'}
              slogan={gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
              logoUrl={gymConfig?.logoMobileUrl || gymConfig?.logoUrl || ''}
              primaryColor={gymConfig?.brandAccent || '#E10600'}
              accentColor={gymConfig?.brandAccent || '#FFFFFF'}
              lightText={true}
              size="sm"
            />
            <nav aria-label="Selector de paneles" className="inline-flex rounded-xl border border-white/10 bg-[#121216] p-1 gap-1">
              <a
                href={adminHref}
                onClick={(e) => {
                  e.preventDefault();
                  navigatePanel(adminHref);
                }}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
              >
                Admin
              </a>
              <a
                href={coachHref}
                onClick={(e) => e.preventDefault()}
                className="rounded-lg bg-[var(--bh-accent,#ef4444)] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                Coach
              </a>
              <a
                href={portalHref}
                onClick={(e) => {
                  e.preventDefault();
                  navigatePanel(portalHref);
                }}
                className="rounded-lg px-3 py-1.5 text-xs font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
              >
                Portal Socios
              </a>
            </nav>
          </div>
        </header>

        <main className="w-full max-w-md mx-auto my-8 px-4">
          <div className="rounded-3xl border border-white/10 bg-[#0e0f14] p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="text-center space-y-1.5">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bh-accent,#ef4444)] text-white shadow-lg">
                <Dumbbell className="h-6 w-6" />
              </div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center justify-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> Portal del Coach (/coach)
              </div>
              <h1 className="text-2xl font-black text-white">Acceso de Entrenadores</h1>
              <p className="text-xs text-zinc-400">
                Ingresa tu WhatsApp a 10 dígitos y tu PIN asignado por Admin.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-500/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-semibold text-red-200"
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Teléfono (10 dígitos)
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={14}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value.replace(/[^\d\s+-]/g, ''))}
                    placeholder="9711000003"
                    className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  PIN (4 dígitos)
                </label>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-widest font-bold text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full rounded-2xl bg-[var(--bh-accent,#ef4444)] text-white py-3 text-sm font-black hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-lg"
              >
                {isLoggingIn ? 'Validando acceso...' : 'Entrar a mi panel de Coach'}
              </button>
            </form>
          </div>
        </main>

        <footer className="text-center text-[11px] font-mono font-semibold text-zinc-500 pb-4">
          Portal Coach · Rutinas, Alumnos y Seguimiento
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#050507] text-white flex flex-col">
      <MobileOfflineBanner />
      <input
        ref={coachAvatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) handleCoachAvatarSelect(picked);
        }}
      />
      {/* Header limpio con safe-area iOS + menú de perfil del Coach */}
      <header className="sticky top-0 z-30 border-b border-[#27272A] bg-[#09090B] text-white pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="mx-auto w-full max-w-5xl px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BlackHorseLogo
              variant="compact"
              brandName={gymConfig?.nombreGym || 'BLACK HORSE'}
              slogan={gymConfig?.eslogan ?? 'WE MAKE PRO ATHLETES'}
              logoUrl={gymConfig?.logoMobileUrl || gymConfig?.logoUrl || ''}
              accentColor={gymConfig?.brandAccent || '#E10600'}
              lightText={true}
              size="sm"
            />
            <span className="hidden xs:inline-block rounded-full bg-[#E10600]/90 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shrink-0">
              {isCoachRoleType ? 'Coach' : 'Recepción'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {hasMemberRole && typeof onSwitchToMemberView === 'function' && (
              <button
                type="button"
                onClick={onSwitchToMemberView}
                className="whitespace-nowrap inline-flex items-center gap-1 rounded-xl border border-[#DC2626]/60 bg-[#DC2626]/15 px-2.5 py-1.5 text-[11px] font-extrabold text-red-200 hover:bg-[#DC2626]/25 transition cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 shrink-0" />
                <span>Mi Entreno</span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                aria-expanded={showCoachProfileMenu}
                aria-haspopup="menu"
                onClick={() => setShowCoachProfileMenu((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-[#27272A] bg-[#18181B] pl-1.5 pr-2.5 py-1 text-left hover:border-zinc-600 transition cursor-pointer"
              >
                {(coachSession.photo_url || coachSession.avatar_url) ? (
                  <img
                    src={coachSession.photo_url || coachSession.avatar_url}
                    alt={coachSession.name}
                    className="h-7 w-7 rounded-full object-cover border border-[#E10600]/80 shrink-0 bg-zinc-900"
                  />
                ) : (
                  <span className="h-7 w-7 rounded-full bg-[#E10600] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                    {String(coachSession.name || 'C').trim().slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-bold text-white max-w-[110px] truncate">
                  {String(coachSession.name || 'Coach').trim().split(/\s+/)[0]}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-150 ${
                    showCoachProfileMenu ? 'rotate-180 text-white' : ''
                  }`}
                />
              </button>

              {showCoachProfileMenu && (
                <>
                  <div
                    aria-hidden="true"
                    onClick={() => setShowCoachProfileMenu(false)}
                    className="fixed inset-0 z-40"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 z-50 rounded-2xl border border-[#27272A] bg-[#121215] p-1.5 shadow-2xl text-left"
                  >
                    <div className="px-3 py-2.5 border-b border-white/10">
                      <div className="text-xs font-black text-white truncate">
                        {coachSession.name}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {coachSession.specialty ||
                          `Entrenamiento ${resolveTenantBrandName(
                            gymConfig?.nombreGym,
                            gymState?.gymConfig?.nombreGym
                          )}`}
                      </div>
                    </div>

                    <div className="py-1 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={isUploadingCoachAvatar}
                        onClick={() => {
                          setShowCoachProfileMenu(false);
                          coachAvatarInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] hover:text-white transition cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span>{isUploadingCoachAvatar ? 'Subiendo foto...' : 'Cambiar foto'}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowCoachProfileMenu(false);
                          setTutorialStep(0);
                          setShowTutorialModal(true);
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] hover:text-white transition cursor-pointer"
                      >
                        <HelpCircle className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span>¿Cómo usar?</span>
                      </button>
                    </div>

                    <div className="my-1 border-t border-white/10" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowCoachProfileMenu(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Cerrar sesión</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-3 sm:px-4 pt-4 pb-28 space-y-4">
        {coachAvatarMsg && (
          <div className="rounded-2xl border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-bold text-red-200">
            {coachAvatarMsg}
          </div>
        )}

        {actionFeedback && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
            {actionFeedback}
          </div>
        )}

        <div key={activeTab} className="animate-bh-tab">
        {activeTab === 'requests' && isCoachRoleType ? (
          <div className="space-y-4">
            {/* Tarjeta compacta de identidad del Coach + 3 KPIs */}
            <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    disabled={isUploadingCoachAvatar}
                    onClick={() => coachAvatarInputRef.current?.click()}
                    title="Cambiar foto de perfil"
                    className="relative h-12 w-12 rounded-2xl bg-[var(--bh-accent,#ef4444)] text-white flex items-center justify-center shrink-0 overflow-hidden cursor-pointer disabled:opacity-60"
                  >
                    {(coachSession.photo_url || coachSession.avatar_url) ? (
                      <img
                        src={coachSession.photo_url || coachSession.avatar_url}
                        alt={coachSession.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Award className="h-5 w-5" />
                    )}
                    <span className="absolute bottom-0 right-0 h-5 w-5 rounded-tl-lg bg-black/85 text-white flex items-center justify-center border-t border-l border-white/20">
                      {isUploadingCoachAvatar ? (
                        <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                      ) : (
                        <Camera className="h-2.5 w-2.5" />
                      )}
                    </span>
                  </button>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">
                      {coachSession.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {coachSession.specialty ||
                        `Coach · ${resolveTenantBrandName(
                          gymConfig?.nombreGym,
                          gymState?.gymConfig?.nombreGym
                        )}`}
                    </div>
                  </div>
                </div>

                {showTutorialButton && (
                  <button
                    type="button"
                    onClick={() => {
                      setTutorialStep(0);
                      setShowTutorialModal(true);
                    }}
                    className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/[0.12] transition cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--bh-accent,#ef4444)]" />
                    <span>Guía</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-2 py-2.5 text-center">
                  <div className="font-mono text-lg font-black text-red-300 leading-tight">
                    {pendingCount}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mt-0.5">
                    Solicitudes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAlumnosSubTab('mine');
                    setSelectedMemberId('');
                    setActiveTab('routines');
                  }}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-2 py-2.5 text-center cursor-pointer transition"
                >
                  <div className="font-mono text-lg font-black text-white leading-tight">
                    {myCoachStudentsList.length}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mt-0.5">
                    Mis alumnos
                  </div>
                </button>
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-2 py-2.5 text-center">
                  <div className="font-mono text-lg font-black text-emerald-300 leading-tight">
                    {todayFloorActivity.length}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mt-0.5">
                    En piso hoy
                  </div>
                </div>
              </div>
            </section>

            {/* Solicitudes entrantes (member_to_coach) */}
            {pendingRequests.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center justify-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>Todo al día · Sin solicitudes pendientes</span>
              </div>
            ) : (
              <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-base font-black text-white flex items-center gap-2">
                    <BellRing className="h-4 w-4 text-[var(--bh-accent,#ef4444)]" />
                    <span>Solicitudes entrantes</span>
                  </h1>
                  <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[var(--bh-accent,#ef4444)] px-2 font-mono text-xs font-black text-white">
                    {pendingRequests.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {pendingRequests.map((req) => {
                    const matchedMember = findMemberForRequest(req);
                    const phoneDigits = normalizarTelefono(
                      req.member_phone || req.memberPhone || matchedMember?.telefono || ''
                    );
                    const memberName =
                      req.member_name || req.memberNombre || matchedMember?.nombre || 'Socio';
                    const reqType =
                      req.request_type ||
                      req.requestType ||
                      `Objetivo · ${req.muscle || 'Asesoría personalizada'}`;
                    const notes = req.notes || req.nota || '';
                    const waHref =
                      phoneDigits.length === 10
                        ? `https://wa.me/52${phoneDigits}?text=${encodeURIComponent(
                            `Hola ${memberName}, soy ${coachSession.name}. Recibí tu solicitud "${reqType}" en ${
                              gymConfig?.nombreGym || 'BLACK HORSE'
                            } y ya la estoy atendiendo.`
                          )}`
                        : '';

                    return (
                      <div
                        key={req.id}
                        className="rounded-2xl border border-red-500/35 bg-white/[0.03] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-base font-black text-white truncate">
                              {memberName}
                            </div>
                            <div className="inline-flex items-center rounded-lg bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-[11px] font-bold text-red-200 mt-1">
                              {reqType}
                            </div>
                            {phoneDigits && (
                              <div className="text-xs font-mono text-zinc-400 mt-1">
                                Tel. {phoneDigits}
                              </div>
                            )}
                            {notes && (
                              <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-zinc-300 mt-2 italic">
                                &ldquo;{notes}&rdquo;
                              </div>
                            )}
                          </div>
                          <span className="shrink-0 rounded-full bg-[var(--bh-accent,#ef4444)] px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                            Pendiente
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAssignMemberId(matchedMember?.id || req.member_id || req.memberId || '');
                              setActiveTab('assign');
                            }}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bh-accent,#ef4444)] px-3 py-2.5 text-xs font-black text-white hover:brightness-110 cursor-pointer"
                          >
                            <Dumbbell className="h-3.5 w-3.5" />
                            <span>Atender y Asignar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleUpdateRequestStatus(req, 'atendida')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[0.12] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Marcar Atendida</span>
                          </button>

                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noreferrer"
                              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>WhatsApp directo a {memberName}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Socios en piso hoy */}
            <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                    <Users className="h-4 w-4 text-[var(--bh-accent,#ef4444)]" />
                    <span>Socios en piso hoy</span>
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Toca un socio para abrir su ficha y rutina.
                  </p>
                </div>
                <span className="rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-300 shrink-0">
                  {todayFloorActivity.length} hoy
                </span>
              </div>

              {todayFloorActivity.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-3.5 py-4 text-xs font-medium text-zinc-400 text-center">
                  Aún no hay entradas registradas hoy en recepción.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/10 bg-black/30 overflow-hidden">
                  {todayFloorActivity.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => {
                        if (entry.memberId) {
                          setSelectedMemberId(entry.memberId);
                        } else {
                          setAlumnosSubTab('all');
                          setMemberSearch(entry.displayName);
                        }
                        setActiveTab('routines');
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.05] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {entry.photoUrl ? (
                          <img
                            src={entry.photoUrl}
                            alt={entry.displayName}
                            className="h-8 w-8 rounded-full object-cover border border-white/20 shrink-0 bg-zinc-900"
                          />
                        ) : (
                          <span className="h-8 w-8 rounded-full bg-white/10 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                            {entry.initials}
                          </span>
                        )}
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {entry.displayName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono font-semibold text-zinc-400">
                        {entry.hora && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-zinc-500" />
                            {entry.hora}
                          </span>
                        )}
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {reportedMachinesActive.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('machines')}
                className="w-full rounded-2xl border border-amber-400/35 bg-amber-500/15 px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-500/20 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-200">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>
                    {reportedMachinesActive.length}{' '}
                    {reportedMachinesActive.length === 1
                      ? 'máquina con reporte activo'
                      : 'máquinas con reporte activo'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 text-amber-300 shrink-0" />
              </button>
            )}

            {attendedRequests.length > 0 && (
              <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-2.5 shadow-xl">
                <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  Historial atendido ({attendedRequests.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {attendedRequests.slice(0, 8).map((req) => {
                    const matchedMember = findMemberForRequest(req);
                    const memberName =
                      req.member_name || req.memberNombre || matchedMember?.nombre || 'Socio';
                    const reqType =
                      req.request_type ||
                      req.requestType ||
                      req.muscle ||
                      'Asesoría';
                    const statusStr = String(req.status || req.estado || 'atendida').toLowerCase();
                    return (
                      <div
                        key={req.id}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {memberName}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">{reqType}</div>
                        </div>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300 shrink-0">
                          {statusStr}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : activeTab === 'assign' && isCoachRoleType ? (
          <GuidedRoutineBuilder
            mode="coach"
            members={membersList}
            machines={allMachines}
            gymExercises={gymState?.gymExercises || []}
            coaches={[]}
            coachSession={coachSession}
            activeUser={{ nombre: coachSession.name, rol: 'Coach' }}
            memberRoutines={combinedMemberRoutines}
            frequencyRequests={combinedRequests}
            initialMode={assignMemberId ? 'member' : 'general'}
            initialMemberId={assignMemberId}
            gymId={gymId}
            theme={theme}
            onSaveMemberRoutine={handleSaveCoachMemberRoutine}
          />
        ) : activeTab === 'routines' && isCoachRoleType ? (
          <div className="space-y-4">
            {!selectedMember ? (
              <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-black text-white">Alumnos</h1>
                    <p className="text-xs text-zinc-400">
                      Gestiona tus alumnos vinculados o invita socios del gimnasio.
                    </p>
                  </div>
                </div>

                {/* 2 Sub-pestañas limpias: Mis alumnos (N) | Todos los socios */}
                <div className="grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-black/40 p-1">
                  <button
                    type="button"
                    onClick={() => setAlumnosSubTab('mine')}
                    className={`rounded-xl py-2 px-2 text-xs font-black transition cursor-pointer ${
                      alumnosSubTab === 'mine'
                        ? 'bg-[var(--bh-accent,#ef4444)] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Mis alumnos ({myCoachStudentsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlumnosSubTab('all')}
                    className={`rounded-xl py-2 px-2 text-xs font-black transition cursor-pointer ${
                      alumnosSubTab === 'all'
                        ? 'bg-white text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Todos los socios ({membersList.length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Buscar por nombre o teléfono..."
                    className="w-full rounded-2xl border border-white/12 bg-black/50 pl-9 pr-3 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                  />
                </div>

                {filteredMembers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-center space-y-2">
                    <p className="text-xs text-zinc-400">
                      {alumnosSubTab === 'mine'
                        ? 'Aún no tienes alumnos vinculados a tu perfil.'
                        : 'Sin socios que coincidan con tu búsqueda.'}
                    </p>
                    {alumnosSubTab === 'mine' && (
                      <button
                        type="button"
                        onClick={() => setAlumnosSubTab('all')}
                        className="rounded-full bg-white text-black px-4 py-1.5 text-xs font-black cursor-pointer"
                      >
                        Explorar todos los socios →
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredMembers.map((m) => {
                      const prog = analyzeWorkoutProgressAndStaleSessions({
                        member: m,
                        accessLogs: accessLogsList,
                      });
                      const hasCustomRoutine = combinedMemberRoutines.some(
                        (r) => !r.is_general && r.member_id === m.id
                      );
                      const isMyStudent = String(m?.coach_id || '').trim() === String(coachSession.id).trim();
                      const pendingInvite = sentPendingInvitationsByMemberId.get(String(m.id));
                      const hasInjury =
                        Boolean(m?.injury_zone && m.injury_zone !== 'none' && m.injury_severity !== 'none');

                      return (
                        <div
                          key={m.id}
                          className="rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] p-3.5 flex items-center justify-between gap-3 transition"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedMemberId(m.id)}
                            className="min-w-0 flex-1 text-left space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-black text-white truncate">
                                {m.nombre || m.name}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                                  hasCustomRoutine || m.rutinaManual
                                    ? 'bg-[var(--bh-accent,#ef4444)] text-white'
                                    : 'bg-white/10 text-zinc-300'
                                }`}
                              >
                                {hasCustomRoutine || m.rutinaManual ? 'Personalizada' : 'General'}
                              </span>
                            </div>

                            <div className="text-[11px] text-zinc-400">
                              {m.objetivo || 'Hipertrofia'} · {m.diasPorSemana || 5}d/sem
                            </div>

                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {hasInjury && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                                  🩹 Cuidar: {m.injury_zone}
                                </span>
                              )}
                              {prog.daysWithoutProgress >= 2 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  {prog.daysWithoutProgress}d sin progreso
                                </span>
                              )}
                            </div>
                          </button>

                          <div className="shrink-0 flex items-center gap-2">
                            {alumnosSubTab === 'all' && !isMyStudent && (
                              pendingInvite ? (
                                <span className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[10px] font-black text-amber-200">
                                  Invitación enviada
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={invitingMemberId === m.id}
                                  onClick={() => handleInviteMember(m)}
                                  className="rounded-xl bg-white text-black px-3 py-1.5 text-[11px] font-black hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                                >
                                  {invitingMemberId === m.id ? 'Enviando...' : 'Invitar a entrenar'}
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedMemberId(m.id)}
                              aria-label={`Ver ficha de ${m.nombre || m.name}`}
                              className="h-8 w-8 rounded-full border border-white/15 bg-white/[0.06] text-zinc-200 flex items-center justify-center cursor-pointer"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              /* Ficha limpia a pantalla completa del alumno seleccionado */
              selectedMemberExportBundle && (
                <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 sm:p-5 space-y-4 shadow-xl animate-bh-pop">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                    <button
                      type="button"
                      onClick={() => setSelectedMemberId('')}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-black text-white hover:bg-white/[0.12] cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>Atrás</span>
                    </button>
                    <span className="text-[11px] font-bold text-zinc-400 truncate">
                      {selectedMember.id}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <h2 className="text-lg font-black text-white truncate">
                        {selectedMember.nombre || selectedMember.name}
                      </h2>
                      <div className="text-xs text-zinc-400">
                        {selectedMemberCloudRoutine?.title ||
                          selectedMemberManualResolved?.titulo ||
                          'Rutina General del Gimnasio'}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAssignMemberId(selectedMember.id);
                          setActiveTab('assign');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--bh-accent,#ef4444)] px-3 py-2.5 text-xs font-black text-white hover:brightness-110 cursor-pointer"
                      >
                        <Dumbbell className="h-3.5 w-3.5 shrink-0" />
                        <span>Editar Rutina</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const { fileName } = downloadWeeklyRoutinePdf(
                            selectedMemberExportBundle.planData
                          );
                          setActionFeedback(`PDF generado: ${fileName}`);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-black text-white hover:bg-white/[0.12] cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5 shrink-0" />
                        <span>PDF</span>
                      </button>
                      <a
                        href={selectedMemberExportBundle.waBundle.waLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-black text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  {/* Perfil deportivo */}
                  <div className="rounded-2xl border border-white/10 bg-black/40 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                        Perfil deportivo
                      </span>
                      <button
                        type="button"
                        disabled={isSavingCoachMemberProfile}
                        onClick={handleSaveSelectedMemberAthletic}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white text-black px-3 py-1.5 text-[11px] font-black hover:bg-zinc-200 disabled:opacity-50 transition cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{isSavingCoachMemberProfile ? 'Guardando...' : 'Guardar perfil'}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Enfoque
                        </label>
                        <select
                          value={coachMemberGender}
                          onChange={(e) =>
                            setCoachMemberGender(e.target.value === 'mujer' ? 'mujer' : 'hombre')
                          }
                          className="w-full rounded-xl border border-white/12 bg-[#0e0f14] px-2.5 py-2 text-xs font-bold text-white focus:outline-none"
                        >
                          <option value="hombre">Hombre</option>
                          <option value="mujer">Mujer</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Nivel
                        </label>
                        <select
                          value={coachMemberExpLevel}
                          onChange={(e) => setCoachMemberExpLevel(e.target.value)}
                          className="w-full rounded-xl border border-white/12 bg-[#0e0f14] px-2.5 py-2 text-xs font-bold text-white focus:outline-none"
                        >
                          {EXPERIENCE_LEVEL_OPTIONS.map((lv) => (
                            <option key={lv.id} value={lv.id}>
                              {lv.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                          Objetivo
                        </label>
                        <select
                          value={`${coachMemberDiscipline}:${coachMemberSubGoal}`}
                          onChange={(e) => {
                            const [dId, sgId] = String(e.target.value || '').split(':');
                            if (dId) setCoachMemberDiscipline(dId);
                            if (sgId) setCoachMemberSubGoal(sgId);
                          }}
                          className="w-full rounded-xl border border-white/12 bg-[#0e0f14] px-2.5 py-2 text-xs font-bold text-white focus:outline-none"
                        >
                          {DISCIPLINE_OPTIONS.flatMap((disc) =>
                            disc.subGoals.map((sg) => (
                              <option key={`${disc.id}:${sg.id}`} value={`${disc.id}:${sg.id}`}>
                                {sg.label} ({disc.label.split(' ')[0]})
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>
                    {coachMemberProfileMsg && (
                      <div
                        className={`text-[11px] font-bold ${
                          coachMemberProfileMsg.startsWith('✓')
                            ? 'text-emerald-300'
                            : 'text-red-300'
                        }`}
                      >
                        {coachMemberProfileMsg}
                      </div>
                    )}
                  </div>

                  {/* Plan semanal */}
                  {selectedMemberCloudRoutine?.days?.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedMemberCloudRoutine.days.map((day, dIdx) => {
                        const rawLabel = String(day.label || `Día ${dIdx + 1}`).trim();
                        const rawFocus = String(day.focus || '').trim();
                        const focusAlreadyInLabel =
                          rawFocus && rawLabel.toLowerCase().includes(rawFocus.toLowerCase());
                        return (
                          <div
                            key={`day-prev-${dIdx}`}
                            className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2"
                          >
                            <div className="text-xs font-black text-white">
                              {rawLabel}
                              {rawFocus && !focusAlreadyInLabel ? ` · ${rawFocus}` : ''}
                            </div>
                            <ul className="space-y-1 text-[11px] text-zinc-300">
                              {(day.exercises || []).map((ex, eIdx) => (
                                <li key={ex.uid || eIdx} className="flex justify-between gap-2">
                                  <span className="truncate font-semibold">
                                    • {ex.name || ex.ejercicio}
                                  </span>
                                  <span className="font-mono text-zinc-400 shrink-0">
                                    {ex.series}×{ex.reps}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedMemberManualResolved && (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
                      <h3 className="text-xs font-black text-zinc-300 uppercase tracking-wider">
                        Rutina previa: {selectedMemberManualResolved.titulo}
                      </h3>
                      <div className="space-y-1.5">
                        {selectedMemberManualResolved.exercises.map((ex) => (
                          <div
                            key={ex.uid}
                            className="rounded-xl border border-white/10 bg-black/40 p-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="font-bold text-white truncate">
                              {ex.ordenFinal}. {ex.ejercicio}
                            </span>
                            <span className="text-zinc-400 font-mono shrink-0">
                              {ex.series} × {ex.reps}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )
            )}
          </div>
        ) : activeTab === 'pos' && hasPosOrStockAccess ? (
          /* ==================== CAJA / STOCK MÓVIL STAFF (SIN CORTES GLOBALES) ==================== */
          <div className="space-y-4">
            {posNotice && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-900">
                {posNotice}
              </div>
            )}

            {canSellPos && (
              <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-[#0F172A] flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-[#E10600]" /> Cobrar Membresía / Visita
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Actualiza la vigencia del socio y registra el ingreso automáticamente en caja.
                    </p>
                  </div>
                </div>

                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={posMemberSearch}
                    onChange={(e) => setPosMemberSearch(e.target.value)}
                    placeholder="Buscar socio por nombre, clave SOC-XXX o teléfono..."
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 py-2 text-xs text-[#0F172A] focus:border-[#E10600] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                  {posFilteredMembers.map((m) => {
                    const selected = posSelectedMemberId === m.id;
                    return (
                      <button
                        key={`pos-m-${m.id}`}
                        type="button"
                        onClick={() => setPosSelectedMemberId(m.id)}
                        className={`text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                          selected
                            ? 'border-[#E10600] bg-red-50/70 font-bold text-[#0F172A]'
                            : 'border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-extrabold truncate">{m.nombre || m.name}</div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {m.id} · Vence: {m.expiry_date || m.fechaVencimiento || 'N/D'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Plan / Tarifa
                    </label>
                    <select
                      value={activePosPlan?.name || ''}
                      onChange={(e) => setPosSelectedPlanName(e.target.value)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold text-[#0F172A]"
                    >
                      {effectivePlans.map((p) => (
                        <option key={p.id || p.name} value={p.name}>
                          {p.name} · ${Number(p.price) || 0} ({p.duration_days || 30}d)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Método de pago
                    </label>
                    <select
                      value={posPaymentMethod}
                      onChange={(e) => setPosPaymentMethod(e.target.value)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-bold text-[#0F172A]"
                    >
                      <option value="Efectivo">Efectivo</option>
                      <option value="Tarjeta">Tarjeta</option>
                      <option value="Transferencia">Transferencia</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={posBusy || !posSelectedMember || !activePosPlan}
                  onClick={handleStaffChargeMembership}
                  style={{ backgroundColor: '#E10600', color: '#FFFFFF' }}
                  className="w-full sm:w-auto rounded-xl px-4 py-2.5 text-xs font-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {posBusy
                    ? 'Procesando...'
                    : `Cobrar $${Number(activePosPlan?.price) || 0} MXN y Renovar`}
                </button>
              </section>
            )}

            {canSellPos && (
              <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3.5 shadow-2xs">
                <h2 className="text-base font-black text-[#0F172A] flex items-center gap-1.5">
                  <ShoppingCart className="h-4 w-4 text-[#E10600]" /> Punto de Venta Rápido (POS)
                </h2>
                {effectiveProducts.length === 0 ? (
                  <p className="text-xs text-slate-500">No hay productos activos disponibles.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {effectiveProducts.map((p) => (
                      <button
                        key={`pos-prod-${p.id}`}
                        type="button"
                        disabled={Number(p.stock) <= 0}
                        onClick={() => handleStaffAddPosCart(p)}
                        className="text-left rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 hover:border-[#E10600] disabled:opacity-45 cursor-pointer"
                      >
                        <div className="text-xs font-extrabold text-[#0F172A] truncate">{p.nombre}</div>
                        <div className="flex items-center justify-between text-[11px] font-mono mt-1">
                          <span className="font-black text-[#E10600]">${p.precioMXN}</span>
                          <span className="text-slate-500">Stock: {p.stock}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {posCart.length > 0 && (
                  <div className="rounded-xl border border-red-200 bg-red-50/40 p-3 space-y-2">
                    {posCart.map((it) => (
                      <div key={it.id} className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F172A]">
                          {it.qty}x {it.nombre}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold">${it.qty * it.precioMXN}</span>
                          <button
                            type="button"
                            onClick={() => setPosCart((prev) => prev.filter((x) => x.id !== it.id))}
                            className="text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-red-200">
                      <span className="text-sm font-black text-[#0F172A] font-mono">
                        Total: $
                        {posCart.reduce((acc, it) => acc + it.qty * it.precioMXN, 0)} MXN ({posPaymentMethod})
                      </span>
                      <button
                        type="button"
                        disabled={posBusy}
                        onClick={handleStaffCompletePosSale}
                        style={{ backgroundColor: '#E10600', color: '#FFFFFF' }}
                        className="rounded-xl px-4 py-2 text-xs font-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        {posBusy ? 'Cobrando...' : 'Confirmar Venta POS'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {canManageStock && (
              <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 space-y-3 shadow-2xs">
                <h2 className="text-base font-black text-[#0F172A] flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-[#E10600]" /> Gestión de Stock (gym_products)
                </h2>
                <div className="space-y-2">
                  {effectiveProducts.map((p) => (
                    <div
                      key={`stk-${p.id}`}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#0F172A] truncate">{p.nombre}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {p.categoria} · ${p.precioMXN} MXN
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={stockDrafts[p.id] ?? p.stock ?? 0}
                          onChange={(e) =>
                            setStockDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-20 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-mono font-bold text-center text-[#0F172A]"
                        />
                        <button
                          type="button"
                          disabled={posBusy}
                          onClick={() => handleStaffSaveStock(p)}
                          className="rounded-lg bg-[#0F172A] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 cursor-pointer"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* ==================== TAB 4: REPORTAR MÁQUINA ==================== */
          <div className="space-y-4">
            {reportedMachinesActive.length > 0 && (
              <section className="rounded-3xl border border-amber-400/30 bg-[#0e0f14] p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>Máquinas con reporte activo ({reportedMachinesActive.length})</span>
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {reportedMachinesActive.map((m) => {
                    const isOut =
                      m.is_active === false || /fuera/i.test(String(m.status || ''));
                    return (
                      <div
                        key={`rep-${m.id}`}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-white truncate">
                            {m.name || m.nombre}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                              isOut
                                ? 'bg-red-500/20 border border-red-500/40 text-red-200'
                                : 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                            }`}
                          >
                            {isOut ? 'Fuera de servicio' : 'Mantenimiento'}
                          </span>
                        </div>
                        {m.issue_note && <p className="text-zinc-300">{m.issue_note}</p>}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[10px] font-semibold text-zinc-500">
                            {m.reported_by ? `Reportó: ${m.reported_by}` : 'Reporte abierto'}
                          </span>
                          <button
                            type="button"
                            disabled={repairingMachineId === m.id}
                            onClick={() => handleMarkMachineOperational(m)}
                            className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-[11px] font-black text-emerald-200 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>
                              {repairingMachineId === m.id ? 'Actualizando...' : 'Marcar operativa'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="rounded-3xl border border-white/10 bg-[#0e0f14] p-4 space-y-4 shadow-xl">
              <div>
                <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-[var(--bh-accent,#ef4444)]" />
                  <span>Reportar falla</span>
                </h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Llega en directo a <strong className="text-zinc-200">Atención Inmediata</strong> en Admin.
                </p>
              </div>

              {faultSuccessMsg && (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-bold text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{faultSuccessMsg}</span>
                </div>
              )}
              {faultErrorMsg && (
                <div className="rounded-2xl border border-red-500/35 bg-red-500/15 px-3.5 py-2.5 text-xs font-bold text-red-200">
                  {faultErrorMsg}
                </div>
              )}

              <form onSubmit={handleSubmitMachineFault} className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">
                    1. Busca y elige la máquina
                  </label>
                  <div className="relative">
                    <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={machineSearchQuery}
                      onChange={(e) => setMachineSearchQuery(e.target.value)}
                      placeholder="Buscar por nombre (ej. Polea, Prensa, Smith)..."
                      className="w-full rounded-xl border border-white/12 bg-black/50 pl-9 pr-3 py-2 text-xs font-semibold text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {reportableMachines
                      .filter((m) => {
                        const q = normalizeText(machineSearchQuery);
                        if (!q) return true;
                        return normalizeText(`${m.name || m.nombre || ''} ${m.category || ''}`).includes(q);
                      })
                      .map((m) => {
                        const isSel = selectedReportMachine?.id === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setReportMachineId(m.id)}
                            className={`text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSel
                                ? 'border-white bg-white text-black font-black'
                                : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.07]'
                            }`}
                          >
                            <span className="truncate">{m.name || m.nombre}</span>
                            {m.is_active === false && (
                              <span className="text-[9px] font-black uppercase text-red-400 shrink-0">
                                Fuera
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    2. Gravedad del reporte
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      {
                        id: 'Mantenimiento preventivo',
                        desc: 'Sigue operable pero requiere ajuste, cable o lubricación.',
                      },
                      {
                        id: 'Fuera de servicio',
                        desc: 'No debe usarse; oculta el aparato de rutinas nuevas.',
                      },
                    ].map((opt) => {
                      const active = reportSeverity === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setReportSeverity(opt.id)}
                          className={`text-left rounded-2xl border-2 p-3 transition cursor-pointer ${
                            active
                              ? opt.id === 'Fuera de servicio'
                                ? 'border-red-500 bg-red-500/15'
                                : 'border-amber-400 bg-amber-500/15'
                              : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="text-xs font-black text-white">{opt.id}</div>
                          <div className="text-[11px] text-zinc-400 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    3. Describe la falla
                  </label>
                  <textarea
                    rows={2}
                    value={reportIssueNote}
                    onChange={(e) => setReportIssueNote(e.target.value)}
                    placeholder="Ej. Cable deshilachado, falta pasador de placas..."
                    className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-[var(--bh-accent,#ef4444)] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingFault || !selectedReportMachine}
                  className="w-full rounded-2xl bg-[var(--bh-accent,#ef4444)] px-5 py-3 text-xs sm:text-sm font-black text-white hover:brightness-110 disabled:opacity-50 transition cursor-pointer shadow-lg inline-flex items-center justify-center gap-2"
                >
                  <Wrench className="h-4 w-4" />
                  <span>{isSubmittingFault ? 'Enviando reporte...' : 'Enviar reporte de máquina'}</span>
                </button>
              </form>
            </section>
          </div>
        )}
        </div>
      </main>

      {/* Modal Tutorial Guiado de 4 pasos (auto-ocultado a los 30 días desde first_login_at) */}
      {showTutorialModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0e0f14] p-5 sm:p-6 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 border border-red-500/35 px-2.5 py-0.5 text-[10px] font-black uppercase text-red-200">
                Guía Rápida Coach · Paso {tutorialStep + 1} de 4
              </div>
              <button
                type="button"
                onClick={() => setShowTutorialModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Cerrar tutorial"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const stepsInfo = [
                {
                  title: '1. Bandeja de Solicitudes',
                  icon: BellRing,
                  body: 'En Inicio ves en tiempo real cuando un socio pide rutina o cambio de objetivo. Puedes abrir su WhatsApp en 1 toque o pasar directo a armar su rutina.',
                },
                {
                  title: '2. Crear Rutina y Pegar Texto',
                  icon: Dumbbell,
                  body: 'En Crear Rutina puedes elegir ejercicios del catálogo, pegar rutinas de WhatsApp con biseries automáticas o usar el Copiloto IA.',
                },
                {
                  title: '3. Alumnos e Invitaciones',
                  icon: Users,
                  body: 'En Alumnos puedes ver tus alumnos vinculados, enviar invitaciones a socios del gym, descargar su rutina en PDF o mandarla por WhatsApp.',
                },
                {
                  title: '4. Reportar Máquina',
                  icon: Wrench,
                  body: 'Reporta máquinas preventivamente o fuera de servicio y márcalas como operativas cuando queden reparadas.',
                },
              ];
              const curr = stepsInfo[tutorialStep] || stepsInfo[0];
              const StepIcon = curr.icon;
              return (
                <div className="space-y-3">
                  <div className="h-12 w-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center">
                    <StepIcon className="h-6 w-6 text-[var(--bh-accent,#ef4444)]" />
                  </div>
                  <h2 className="text-lg font-black text-white">{curr.title}</h2>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{curr.body}</p>
                </div>
              );
            })()}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={tutorialStep === 0}
                onClick={() => setTutorialStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Anterior
              </button>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === tutorialStep ? 'w-5 bg-[var(--bh-accent,#ef4444)]' : 'w-1.5 bg-zinc-600'
                    }`}
                  />
                ))}
              </div>
              {tutorialStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setTutorialStep((s) => Math.min(3, s + 1))}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--bh-accent,#ef4444)] px-4 py-2 text-xs font-extrabold text-white cursor-pointer"
                >
                  Siguiente <ChevronRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTutorialModal(false)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white px-4 py-2 text-xs font-black text-black cursor-pointer"
                >
                  ¡Entendido!
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Barra de navegación inferior fija estilo app nativa (adaptada a permisos role_type / POS) */}
      <nav
        aria-label="Navegación Móvil de Staff"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#27272A] bg-[#09090B]/95 backdrop-blur-md pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div
          className={`mx-auto max-w-3xl px-2 pt-1.5 grid items-end gap-1 ${
            isCoachRoleType
              ? hasPosOrStockAccess
                ? 'grid-cols-5'
                : 'grid-cols-4'
              : hasPosOrStockAccess
              ? 'grid-cols-2'
              : 'grid-cols-1'
          }`}
        >
          {isCoachRoleType && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-90 cursor-pointer ${
                  activeTab === 'requests' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <div className="relative">
                  <Home className={`h-5 w-5 ${activeTab === 'requests' ? 'text-[#E10600]' : ''}`} />
                  {pendingCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E10600] px-1 font-mono text-[9px] font-black text-white ring-2 ring-[#09090B]">
                      {pendingCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-extrabold leading-none">Inicio</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('assign')}
                className="flex flex-col items-center justify-center gap-1 -mt-4 transition-all duration-200 active:scale-90 cursor-pointer group"
              >
                <span
                  className={`h-12 w-14 rounded-2xl flex items-center justify-center shadow-lg transition ${
                    activeTab === 'assign'
                      ? 'bg-[#E10600] text-white ring-2 ring-white scale-105'
                      : 'bg-[#E10600] text-white/95 hover:brightness-110'
                  }`}
                >
                  <Dumbbell className="h-5 w-5" />
                </span>
                <span
                  className={`text-[10px] font-black leading-none ${
                    activeTab === 'assign' ? 'text-white' : 'text-zinc-300'
                  }`}
                >
                  Crear Rutina
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('routines')}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-90 cursor-pointer ${
                  activeTab === 'routines' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Users className={`h-5 w-5 ${activeTab === 'routines' ? 'text-[#E10600]' : ''}`} />
                <span className="text-[10px] font-extrabold leading-none">Alumnos</span>
              </button>
            </>
          )}

          {hasPosOrStockAccess && (
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-90 cursor-pointer ${
                activeTab === 'pos' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ShoppingCart className={`h-5 w-5 ${activeTab === 'pos' ? 'text-[#E10600]' : ''}`} />
              <span className="text-[10px] font-extrabold leading-none">Caja / Stock</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('machines')}
            className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all duration-200 active:scale-90 cursor-pointer ${
              activeTab === 'machines' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className="relative">
              <Wrench className={`h-5 w-5 ${activeTab === 'machines' ? 'text-[#E10600]' : ''}`} />
              {reportedMachinesActive.length > 0 && (
                <span className="absolute -top-1 -right-2 inline-flex h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-[#09090B]" />
              )}
            </div>
            <span className="text-[10px] font-extrabold leading-none text-center">Reportar Máq.</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

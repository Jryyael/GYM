import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellRing,
  CalendarCheck,
  Check,
  Clock,
  Dumbbell,
  ExternalLink,
  Flame,
  LogOut,
  RefreshCw,
  Scale,
  Send,
  Smartphone,
  Sparkles,
  Target,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { backendSync, setApiUserRole } from '../services/apiClient';
import { filterCollectionByGymId } from '../services/gymApi';
import { authenticateMemberPortalInSupabase, isSupabaseConfigured } from '../services/syncEngine';
import {
  applyMissedWorkoutAdjustment,
  buildMemberWeeklySummary,
  computeMemberAttendanceStats,
  normalizeCanonicalMuscleGroup,
  normalizeOpeningDays,
} from '../utils/attendanceUtils';
import {
  PORTAL_MUSCLE_GROUPS,
  evaluateFrequencyAdjustment,
} from '../utils/frequencyPlanner';
import {
  buildGoalRecommendations,
  pickDailyMotivationalQuote,
} from '../utils/portalRecommendations';
import { enrichMember, toISODate } from '../utils/memberEnrich';
import {
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  generateSmartRoutine,
  getWeekdayKey,
} from '../utils/routineEngine';
import {
  DEFAULT_GYM_ID,
  checkPortalLoginLockout,
  clearPortalLoginFailures,
  clearPortalSession,
  formatMXN,
  loadPortalSession,
  normalizarTelefono,
  recordPortalLoginFailure,
  resolveMemberPortalPin,
  sanitizeMemberForClientPortal,
  savePortalSession,
  verifyPortalSessionProof,
} from '../utils/storage';
import SafeImage from './SafeImage';
import JsoLogo from './JsoLogo';

function formatCountdown(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}m ${sec}s` : `${sec}s`;
}

function phoneMatches(a = '', b = '') {
  const na = normalizarTelefono(a);
  const nb = normalizarTelefono(b);
  return Boolean(na && nb && na === nb);
}

export default function MemberPortalPage({
  gymState,
  liveOccupancy,
  isOfflineEffective = false,
  onSubmitPaymentNotice,
  onSaveWeight,
  onLogExercise,
  onSubmitFrequencyRequest,
  onToggleRestDay,
  onPortalSelfExit,
  onExitPortal,
  onGoToStaffLogin,
  onPortalSessionChange,
}) {
  const gymConfig = gymState?.gymConfig || {};
  const gymId = gymConfig?.gym_id || DEFAULT_GYM_ID;
  const membersList = useMemo(
    () => filterCollectionByGymId(gymState?.members || [], gymId),
    [gymState?.members, gymId]
  );
  const machinesList = useMemo(
    () => filterCollectionByGymId(gymState?.machines || [], gymId),
    [gymState?.machines, gymId]
  );
  const noticesList = useMemo(
    () => filterCollectionByGymId(gymState?.paymentNotices || [], gymId),
    [gymState?.paymentNotices, gymId]
  );
  const accessLogsList = useMemo(
    () => filterCollectionByGymId(gymState?.accessLogs || [], gymId),
    [gymState?.accessLogs, gymId]
  );

  const [portalSession, setPortalSession] = useState(() => loadPortalSession(gymId));
  const [sessionMemberId, setSessionMemberId] = useState(() => portalSession?.memberId || '');
  const [remoteMember, setRemoteMember] = useState(() => portalSession?.memberSnapshot || null);
  const [remotePlan, setRemotePlan] = useState(() => portalSession?.monthlyPlan || null);
  const [remoteNotices, setRemoteNotices] = useState(() => portalSession?.paymentNotices || null);
  const [remoteFrequencyRequests, setRemoteFrequencyRequests] = useState(
    () => portalSession?.frequencyRequests || []
  );
  const [remoteGym, setRemoteGym] = useState(() => portalSession?.portalGym || null);
  const [remoteAttendance, setRemoteAttendance] = useState(
    () => portalSession?.attendanceSummary || null
  );

  const [whatsappInput, setWhatsappInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [lockTick, setLockTick] = useState(0);
  const cleanPhoneTyped = useMemo(() => normalizarTelefono(whatsappInput), [whatsappInput]);
  const liveLockStatus = useMemo(() => {
    if (!cleanPhoneTyped || cleanPhoneTyped.length < 10) {
      return { locked: false, remainingMs: 0 };
    }
    return checkPortalLoginLockout(gymId, cleanPhoneTyped);
  }, [gymId, cleanPhoneTyped, lockTick, authError]);

  useEffect(() => {
    if (!liveLockStatus.locked) return undefined;
    const t = setInterval(() => setLockTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [liveLockStatus.locked]);

  const [selectedDayKey, setSelectedDayKey] = useState(() => getWeekdayKey());
  const [completedExercises, setCompletedExercises] = useState({});
  const [routineAdjustmentMode, setRoutineAdjustmentMode] = useState('normal');
  const [priorityMuscle, setPriorityMuscle] = useState('Pecho');
  const [priorityFreq, setPriorityFreq] = useState(2);
  const [freqNote, setFreqNote] = useState('');
  const [freqStatusMsg, setFreqStatusMsg] = useState('');
  const [freqErrorMsg, setFreqErrorMsg] = useState('');
  const [isSubmittingFreq, setIsSubmittingFreq] = useState(false);
  const [quoteOffset, setQuoteOffset] = useState(0);
  const [restDayFeedback, setRestDayFeedback] = useState('');
  const [exitFeedback, setExitFeedback] = useState('');

  // Payment notice modal/drawer state ("Voy a renovar / Avisar pago")
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [cuandoPaga, setCuandoPaga] = useState('Hoy');
  const [horaLlegada, setHoraLlegada] = useState('18:00');
  const [metodoPago, setMetodoPago] = useState('Efectivo');
  const [tarifaNotice, setTarifaNotice] = useState('Mensualidad');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeError, setNoticeError] = useState('');
  const [isSendingNotice, setIsSendingNotice] = useState(false);

  // Daily weight & height state
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [weightMessage, setWeightMessage] = useState('');
  const [weightError, setWeightError] = useState('');
  const [isSavingWeight, setIsSavingWeight] = useState(false);

  // Verify session integrity against localStorage tampering & backend /api/portal/me
  useEffect(() => {
    const currentSession = loadPortalSession(gymId);
    if (!currentSession) {
      if (sessionMemberId) {
        setSessionMemberId('');
        setRemoteMember(null);
      }
      return;
    }

    const localMatch = membersList.find((m) => m.id === currentSession.memberId);
    if (localMatch && !verifyPortalSessionProof(currentSession, localMatch)) {
      clearPortalSession();
      setPortalSession(null);
      setSessionMemberId('');
      setRemoteMember(null);
      setAuthError('Sesión inválida detectada. Por seguridad inicia sesión nuevamente.');
      onPortalSessionChange?.(null);
      return;
    }

    if (currentSession.portalToken && !isOfflineEffective) {
      let active = true;
      backendSync.portalMe(currentSession.portalToken, gymId).then((res) => {
        if (!active) return;
        if (res && res.ok === false && !res.offlineForced) {
          clearPortalSession();
          setPortalSession(null);
          setSessionMemberId('');
          setRemoteMember(null);
          setAuthError(res.error?.message || 'Tu sesión expiró. Inicia sesión nuevamente.');
          onPortalSessionChange?.(null);
        } else if (res?.ok && res.member) {
          setRemoteMember(sanitizeMemberForClientPortal(res.member));
          if (res.monthlyPlan) setRemotePlan(res.monthlyPlan);
          if (res.gym) setRemoteGym(res.gym);
          if (res.attendanceSummary) setRemoteAttendance(res.attendanceSummary);
          if (Array.isArray(res.paymentNotices)) setRemoteNotices(res.paymentNotices);
          if (Array.isArray(res.frequencyRequests)) setRemoteFrequencyRequests(res.frequencyRequests);
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [gymId, isOfflineEffective, membersList, sessionMemberId]);

  const rawMember = useMemo(() => {
    if (!sessionMemberId) return null;
    const localHit = membersList.find((m) => m.id === sessionMemberId);
    if (localHit) {
      if (portalSession && !verifyPortalSessionProof(portalSession, localHit)) {
        return null;
      }
      return sanitizeMemberForClientPortal(enrichMember(localHit));
    }
    if (
      remoteMember &&
      remoteMember.id === sessionMemberId &&
      (remoteMember.gym_id || gymId) === (portalSession?.gym_id || gymId)
    ) {
      return sanitizeMemberForClientPortal(remoteMember);
    }
    return null;
  }, [membersList, sessionMemberId, portalSession, remoteMember, gymId]);
  const member = useMemo(() => (rawMember ? enrichMember(rawMember) : null), [rawMember]);

  // Load daily exercise checkmarks, missed-workout adjustment choice & today's weight input
  const todayISO = toISODate();
  useEffect(() => {
    if (!member?.id) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      const doneKey = `gymflow_portal_done_${member.id}_${todayISO}`;
      const adjKey = `gymflow_portal_adj_${member.id}_${todayISO}`;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(doneKey) || '{}');
        setCompletedExercises(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        setCompletedExercises({});
      }
      try {
        const savedAdj = window.localStorage.getItem(adjKey);
        setRoutineAdjustmentMode(savedAdj === 'recuperar' ? 'recuperar' : 'normal');
      } catch {
        setRoutineAdjustmentMode('normal');
      }
    }
    const todayWeight = (member.pesoHistorial || []).find((w) => w.fecha === todayISO);
    setWeightInput(todayWeight ? String(todayWeight.pesoKg) : '');
    setHeightInput(member.estaturaCm ? String(member.estaturaCm) : '');
  }, [member?.id, member?.estaturaCm, member?.pesoHistorial, todayISO]);

  const getExerciseStatus = (ex, dayKey) => {
    const exName = ex?.machine?.nombre || ex?.ejercicio || '';
    const fromLogs = (member?.exerciseLogs || []).find(
      (item) => item.fecha === todayISO && item.diaKey === dayKey && item.ejercicio === exName
    );
    if (fromLogs?.status === 'hecho' || fromLogs?.status === 'saltado') {
      return fromLogs.status;
    }
    const uidKey = ex?.uid || ex?.machine?.id || `${dayKey}-${exName}`;
    if (completedExercises[uidKey] === 'hecho' || completedExercises[uidKey] === true) return 'hecho';
    if (completedExercises[uidKey] === 'saltado') return 'saltado';
    return 'pendiente';
  };

  const handleLogExerciseStatus = async (ex, dayPlan, desiredStatus) => {
    if (!member?.id) return;
    const dayKey = dayPlan?.dayKey || 'lunes';
    const exName = ex?.machine?.nombre || ex?.ejercicio || '';
    const uidKey = ex?.uid || ex?.machine?.id || `${dayKey}-${exName}`;
    const currentStatus = getExerciseStatus(ex, dayKey);
    const nextStatus = currentStatus === desiredStatus ? 'pendiente' : desiredStatus;
    const grupoMuscular = normalizeCanonicalMuscleGroup(
      ex?.machine?.zonaMuscular || dayPlan?.focusLabel || '',
      exName
    );

    setCompletedExercises((prev) => {
      const next = { ...prev, [uidKey]: nextStatus };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            `gymflow_portal_done_${member.id}_${todayISO}`,
            JSON.stringify(next)
          );
        }
      } catch {
        // ignore
      }
      return next;
    });

    const baseLogs = Array.isArray(rawMember?.exerciseLogs) ? rawMember.exerciseLogs : [];
    const nextLogs = baseLogs.filter(
      (item) => !(item.fecha === todayISO && item.diaKey === dayKey && item.ejercicio === exName)
    );
    if (nextStatus !== 'pendiente') {
      nextLogs.unshift({
        uuid: `exlog-${Date.now().toString().slice(-6)}`,
        fecha: todayISO,
        diaKey,
        ejercicio: exName,
        grupoMuscular,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      });
    }
    const optimisticMember = sanitizeMemberForClientPortal({
      ...rawMember,
      exerciseLogs: nextLogs.slice(0, 300),
    });
    setRemoteMember(optimisticMember);
    if (portalSession) {
      savePortalSession({ ...portalSession, memberSnapshot: optimisticMember });
    }

    try {
      const res = onLogExercise
        ? await onLogExercise(
            {
              memberId: member.id,
              fecha: todayISO,
              diaKey,
              ejercicio: exName,
              grupoMuscular,
              status: nextStatus,
            },
            portalSession?.portalToken || ''
          )
        : await backendSync.logPortalExercise(
            {
              memberId: member.id,
              fecha: todayISO,
              diaKey,
              ejercicio: exName,
              grupoMuscular,
              status: nextStatus,
            },
            portalSession?.portalToken || ''
          );
      if (res?.ok && res.member) {
        const syncedMember = sanitizeMemberForClientPortal(res.member);
        setRemoteMember(syncedMember);
        if (portalSession) {
          savePortalSession({ ...portalSession, memberSnapshot: syncedMember });
        }
      }
    } catch {
      // Optimistic + syncQueue handles offline seamlessly
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setAuthError('');

    const cleanPhone = normalizarTelefono(whatsappInput);
    const cleanPin = pinInput.replace(/\D/g, '').trim();
    if (!cleanPhone || cleanPhone.length < 10) {
      setAuthError('Ingresa un número de teléfono válido a 10 dígitos (ej. 971 123 4567).');
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setAuthError('El PIN debe tener exactamente 4 dígitos numéricos.');
      return;
    }

    const lockStatus = checkPortalLoginLockout(gymId, cleanPhone);
    if (lockStatus.locked) {
      setAuthError(
        `Bloqueo temporal del Portal Móvil de Socios (/mi-gym) para este teléfono por demasiados intentos fallidos (restan ${formatCountdown(
          lockStatus.remainingMs
        )}). El acceso del staff es independiente en Panel de Recepción (/).`
      );
      return;
    }

    setIsLoggingIn(true);
    try {
      let matchedId = '';
      let matchedGymId = gymId;
      let matchedName = '';
      let portalToken = '';
      let memberSnapshot = null;
      let monthlyPlan = null;
      let memberNotices = null;
      let memberFreqRequests = [];
      let portalGym = null;
      let attendanceSummary = null;
      let serverUnreachable = false;

      if (!isOfflineEffective && isSupabaseConfigured()) {
        const supaRes = await authenticateMemberPortalInSupabase({
          gymId,
          phone: cleanPhone,
          pin: cleanPin,
        });
        if (supaRes?.ok && supaRes.member?.id) {
          matchedId = supaRes.member.id;
          matchedGymId = supaRes.member.gym_id || gymId;
          matchedName = supaRes.member.nombre || '';
          memberSnapshot = sanitizeMemberForClientPortal(enrichMember(supaRes.member));
          portalGym = supaRes.gym || null;
        } else if (supaRes?.wrongPin) {
          const failState = recordPortalLoginFailure(gymId, cleanPhone);
          setAuthError(
            failState.locked
              ? 'Demasiados intentos fallidos en el Portal de Socios (/mi-gym). Bloqueado temporalmente 5 minutos (Panel de Recepción / es independiente).'
              : `PIN incorrecto en Portal de Socios. Te quedan ${failState.remainingAttempts} intento(s) antes del bloqueo de 5 minutos.`
          );
          return;
        } else if (supaRes?.unreachable) {
          serverUnreachable = true;
        }
      }

      if (!matchedId && !isOfflineEffective) {
        const res = await backendSync.portalLogin({
          gym_id: gymId,
          whatsapp: cleanPhone,
          pin: cleanPin,
        });
        if (res?.ok && res.member?.id) {
          matchedId = res.member.id;
          matchedGymId = res.member.gym_id || gymId;
          matchedName = res.member.nombre || '';
          portalToken = res.portalToken || '';
          memberSnapshot = sanitizeMemberForClientPortal(res.member);
          monthlyPlan = res.monthlyPlan || null;
          memberNotices = Array.isArray(res.paymentNotices) ? res.paymentNotices : null;
          memberFreqRequests = Array.isArray(res.frequencyRequests) ? res.frequencyRequests : [];
          portalGym = res.gym || null;
          attendanceSummary = res.attendanceSummary || null;
        } else if (res && res.ok === false && !res.offlineForced) {
          const failState =
            res.error?.code === 'PORTAL_RATE_LIMITED'
              ? recordPortalLoginFailure(
                  gymId,
                  cleanPhone,
                  Date.now() + (Number(res.error?.details?.remainingMs) || 5 * 60 * 1000)
                )
              : recordPortalLoginFailure(gymId, cleanPhone);
          setAuthError(
            res?.error?.message ||
              (failState.locked
                ? 'Demasiados intentos fallidos. Bloqueado temporalmente por 5 minutos.'
                : `Teléfono o PIN incorrecto. Te quedan ${failState.remainingAttempts} intento(s).`)
          );
          return;
        } else {
          serverUnreachable = true;
        }
      }

      if (!matchedId) {
        const phoneMatch = membersList.find((m) => phoneMatches(m.telefono, cleanPhone));
        const localHit =
          phoneMatch && resolveMemberPortalPin(phoneMatch) === cleanPin ? phoneMatch : null;
        if (!localHit) {
          if (serverUnreachable && membersList.length === 0) {
            setAuthError(
              'No hay conexión con el servidor en este momento. Verifica tu internet e intenta de nuevo.'
            );
            return;
          }
          const failState = recordPortalLoginFailure(gymId, cleanPhone);
          if (failState.locked) {
            setAuthError(
              'Demasiados intentos fallidos (5) en el Portal Móvil de Socios (/mi-gym). Acceso bloqueado temporalmente 5 minutos para este teléfono (Panel de Recepción / no se bloquea aquí).'
            );
            return;
          }
          setAuthError(
            phoneMatch
              ? `PIN incorrecto. Te quedan ${failState.remainingAttempts} intento(s) antes del bloqueo de 5 minutos.`
              : serverUnreachable
              ? `Sin conexión con el servidor y teléfono no encontrado en copia local. (${failState.remainingAttempts} intento(s) restantes).`
              : `Teléfono no encontrado o PIN incorrecto para este gimnasio. Te quedan ${failState.remainingAttempts} intento(s).`
          );
          return;
        }
        matchedId = localHit.id;
        matchedName = localHit.nombre || '';
        memberSnapshot = sanitizeMemberForClientPortal(enrichMember(localHit));
        memberFreqRequests = filterCollectionByGymId(
          gymState?.frequencyRequests || [],
          gymId
        ).filter((r) => r.memberId === localHit.id);
      }

      clearPortalLoginFailures(gymId, cleanPhone);
      setSessionMemberId(matchedId);
      setRemoteMember(memberSnapshot);
      setRemotePlan(monthlyPlan);
      setRemoteNotices(memberNotices);
      setRemoteFrequencyRequests(memberFreqRequests);
      setRemoteGym(portalGym);
      setRemoteAttendance(attendanceSummary);

      const savedSession = savePortalSession({
        gym_id: matchedGymId,
        memberId: matchedId,
        nombre: matchedName,
        telefono: cleanPhone,
        pin: cleanPin,
        portalToken,
        memberSnapshot,
        monthlyPlan,
        portalGym,
        attendanceSummary,
        paymentNotices: memberNotices,
        frequencyRequests: memberFreqRequests,
      });
      setPortalSession(savedSession);
      setApiUserRole('socio', matchedName || 'Socio', false);
      onPortalSessionChange?.(savedSession);
    } catch (err) {
      setAuthError(err?.message || 'Error al iniciar sesión. Verifica tu conexión e intenta de nuevo.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setSessionMemberId('');
    setPortalSession(null);
    setRemoteMember(null);
    setRemotePlan(null);
    setRemoteNotices(null);
    setRemoteFrequencyRequests([]);
    setRemoteGym(null);
    setRemoteAttendance(null);
    setPinInput('');
    setNoticeMessage('');
    setNoticeError('');
    setWeightMessage('');
    setWeightError('');
    clearPortalSession();
    onPortalSessionChange?.(null);
  };

  const effectiveOpeningDays = useMemo(
    () => normalizeOpeningDays(remoteGym?.diasApertura || gymConfig?.diasApertura),
    [remoteGym?.diasApertura, gymConfig?.diasApertura]
  );

  const attendanceStats = useMemo(() => {
    if (!member) return null;
    const remoteDates = Array.isArray(remoteAttendance?.checkedInDates)
      ? remoteAttendance.checkedInDates.map((d) => ({
          id: `REM-${d}`,
          memberId: member.id,
          fecha: d,
          permitido: true,
        }))
      : [];
    return computeMemberAttendanceStats({
      member,
      accessLogs: [...accessLogsList, ...remoteDates],
      diasApertura: effectiveOpeningDays,
    });
  }, [member, accessLogsList, remoteAttendance, effectiveOpeningDays]);

  const weeklySummary = useMemo(() => {
    if (!member) return null;
    const remoteDates = Array.isArray(remoteAttendance?.checkedInDates)
      ? remoteAttendance.checkedInDates.map((d) => ({
          id: `REM-${d}`,
          memberId: member.id,
          fecha: d,
          permitido: true,
        }))
      : [];
    return buildMemberWeeklySummary({
      member,
      accessLogs: [...accessLogsList, ...remoteDates],
      diasApertura: effectiveOpeningDays,
    });
  }, [member, accessLogsList, remoteAttendance, effectiveOpeningDays]);

  const frequencyEvaluation = useMemo(
    () =>
      evaluateFrequencyAdjustment({
        muscle: priorityMuscle,
        targetFrequency: priorityFreq,
        daysPerWeek: member?.diasPorSemana || 5,
        existingSchedule: member?.rutinaSemanal || {},
        sexo: member?.sexo || 'hombre',
      }),
    [priorityMuscle, priorityFreq, member]
  );

  const memberFrequencyRequests = useMemo(() => {
    if (!member) return [];
    const byId = new Map();
    [
      ...(remoteFrequencyRequests || []),
      ...filterCollectionByGymId(gymState?.frequencyRequests || [], gymId),
    ].forEach((r) => {
      if (r && r.id && r.memberId === member.id) byId.set(r.id, r);
    });
    return [...byId.values()];
  }, [remoteFrequencyRequests, gymState?.frequencyRequests, gymId, member]);

  const handleFrequencySubmit = async (autoApply) => {
    if (!member || isSubmittingFreq) return;
    setFreqErrorMsg('');
    setFreqStatusMsg('');
    if (autoApply && !frequencyEvaluation.canAutoApply) {
      setFreqErrorMsg(frequencyEvaluation.warning);
      return;
    }
    setIsSubmittingFreq(true);
    try {
      const payload = {
        memberId: member.id,
        muscle: frequencyEvaluation.muscle,
        frequency: frequencyEvaluation.frequency,
        autoApply: Boolean(autoApply),
        schedulePatch: frequencyEvaluation.schedulePatch,
        warning: frequencyEvaluation.warning,
        nota: freqNote.trim(),
        coachAsignado: coachNombre,
      };
      const res = onSubmitFrequencyRequest
        ? await onSubmitFrequencyRequest(payload, portalSession?.portalToken || '')
        : await backendSync.createFrequencyRequest(payload, portalSession?.portalToken || '');

      if (res && res.ok === false && !res.offlineQueued) {
        setFreqErrorMsg(res.error || 'No se pudo procesar tu ajuste de frecuencia.');
        return;
      }

      if (res?.member) {
        const nextM = sanitizeMemberForClientPortal(res.member);
        setRemoteMember(nextM);
        if (portalSession) {
          savePortalSession({ ...portalSession, memberSnapshot: nextM });
        }
      }
      if (res?.request) {
        setRemoteFrequencyRequests((prev) => [
          res.request,
          ...(prev || []).filter((x) => x.id !== res.request.id),
        ]);
      }
      setFreqNote('');
      setFreqStatusMsg(
        res?.message ||
          (autoApply
            ? `Frecuencia F${frequencyEvaluation.frequency} aplicada en ${frequencyEvaluation.muscle}.`
            : `Solicitud enviada a ${coachNombre} para ${frequencyEvaluation.muscle} (F${frequencyEvaluation.frequency}).`)
      );
    } catch (err) {
      setFreqErrorMsg(err?.message || 'Error al enviar solicitud de frecuencia.');
    } finally {
      setIsSubmittingFreq(false);
    }
  };

  const baseMonthlyDays = useMemo(() => {
    if (!rawMember) return [];
    if (machinesList.length === 0 && Array.isArray(remotePlan?.days) && remotePlan.days.length > 0) {
      return remotePlan.days;
    }
    const daysCount = Math.min(7, Math.max(1, Number(rawMember.diasPorSemana) || 5));
    const coachNombre =
      rawMember.coachAsignado || gymConfig?.coachPrincipal || 'Coach Principal';
    return WEEKDAY_ORDER.slice(0, daysCount).map((dayKey) => {
      const customDay = rawMember?.rutinaSemanal?.[dayKey];
      if (customDay && Array.isArray(customDay.ejercicios) && customDay.ejercicios.length > 0) {
        return {
          dayKey,
          dayLabel: WEEKDAY_LABELS[dayKey],
          focusLabel: customDay.label || 'Rutina personalizada',
          exercises: customDay.ejercicios.map((ex, idx) => ({
            uid: ex.uid || `SEED-${dayKey}-${idx + 1}`,
            ejercicio: ex.nombre || ex.ejercicio || `Ejercicio ${idx + 1}`,
            series: Number(ex.series) || 3,
            reps: ex.reps || '10–12 reps',
            descansoSeg: Number(ex.descansoSeg) || 60,
            notas: ex.notas || '',
            machine: {
              id: ex.machineId || `SEED-${dayKey}-${idx + 1}`,
              nombre: ex.nombre || ex.ejercicio || `Ejercicio ${idx + 1}`,
              zonaMuscular: ex.grupoMuscular || customDay.grupos?.[0] || 'Fuerza',
            },
          })),
        };
      }
      const r = generateSmartRoutine({
        machines: machinesList,
        timeSlot: gymState?.timeSlot || 'pico',
        goal: rawMember.objetivo || 'Hipertrofia',
        level: rawMember.nivel || 'Intermedio',
        daysPerWeek: daysCount,
        memberName: rawMember.nombre,
        sexo: rawMember.sexo === 'mujer' ? 'mujer' : 'hombre',
        dayKey,
        plantillasRutina: gymConfig?.plantillasRutina,
        memberSchedule: rawMember.rutinaSemanal,
        coachNombre,
      });
      return {
        dayKey,
        dayLabel: WEEKDAY_LABELS[dayKey],
        focusLabel: r.dayContext?.focusLabel || 'Entrenamiento',
        exercises: r.exercises || [],
      };
    });
  }, [rawMember, machinesList, remotePlan, gymState?.timeSlot, gymConfig]);

  const todayKey = getWeekdayKey();
  const monthlyDays = useMemo(
    () =>
      applyMissedWorkoutAdjustment({
        days: baseMonthlyDays,
        todayKey,
        missedLastWorkout: attendanceStats?.missedLastWorkout || null,
        mode: routineAdjustmentMode,
      }),
    [baseMonthlyDays, todayKey, attendanceStats?.missedLastWorkout, routineAdjustmentMode]
  );

  const handleSelectRoutineAdjustment = (mode) => {
    setRoutineAdjustmentMode(mode);
    if (mode === 'recuperar') {
      setSelectedDayKey(todayKey);
    }
    try {
      if (member?.id && typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`gymflow_portal_adj_${member.id}_${todayISO}`, mode);
      }
    } catch {
      // ignore
    }
  };

  const activeDayPlan =
    monthlyDays.find((d) => d.dayKey === selectedDayKey) || monthlyDays[0] || null;
  const activeExercises = activeDayPlan?.exercises || [];
  const doneCount = activeExercises.filter(
    (ex) => getExerciseStatus(ex, activeDayPlan?.dayKey) === 'hecho'
  ).length;

  const memberPendingNotices = useMemo(() => {
    if (!member) return [];
    const byId = new Map();
    [...(remoteNotices || []), ...noticesList].forEach((n) => {
      if (n && n.id) byId.set(n.id, n);
    });
    return [...byId.values()].filter((n) => n.memberId === member.id && n.estado === 'pendiente');
  }, [noticesList, remoteNotices, member]);

  const coachNombre =
    rawMember?.coachAsignado || gymConfig?.coachPrincipal || 'Coach Principal';
  const coachWaHref = useMemo(() => {
    const rawDigits = String(gymConfig?.whatsappNumero || '').replace(/\D/g, '');
    const text = `Hola ${coachNombre}, soy ${member?.nombre || 'socio'} (${gymConfig?.nombreGym || 'Gym'}) y me gustaría pedir asesoría sobre mi rutina.`;
    return rawDigits
      ? `https://wa.me/${rawDigits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [gymConfig?.whatsappNumero, gymConfig?.nombreGym, coachNombre, member?.nombre]);

  const handleSubmitNotice = async (e) => {
    e.preventDefault();
    if (!member || isSendingNotice) return;
    setNoticeError('');
    setNoticeMessage('');

    if (memberPendingNotices.length > 0) {
      setNoticeError('Ya tienes un aviso pendiente de confirmación en recepción.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(String(horaLlegada || ''))) {
      setNoticeError('Indica una hora aproximada de llegada válida.');
      return;
    }

    setIsSendingNotice(true);
    try {
      const result = await onSubmitPaymentNotice?.(
        {
          memberId: member.id,
          memberNombre: member.nombre,
          telefono: member.telefono,
          cuandoPaga,
          horaLlegada,
          metodoPago,
          tarifa: tarifaNotice,
        },
        portalSession?.portalToken || ''
      );
      if (result && result.ok === false) {
        setNoticeError(result.error || 'No se pudo enviar el aviso de pago.');
        return;
      }
      if (result === false) {
        setNoticeError('No se pudo registrar tu aviso de pago. Intenta nuevamente.');
        return;
      }

      const createdNotice = result?.notice || result;
      setShowNoticeForm(false);
      if (createdNotice && typeof createdNotice === 'object') {
        const baseNotices = Array.isArray(remoteNotices) ? remoteNotices : [];
        const nextRemoteNotices = createdNotice.id
          ? [createdNotice, ...baseNotices.filter((n) => n.id !== createdNotice.id)]
          : [createdNotice, ...baseNotices];
        setRemoteNotices(nextRemoteNotices);
        if (portalSession) {
          savePortalSession({ ...portalSession, paymentNotices: nextRemoteNotices });
        }
      }
      setNoticeMessage(
        `Aviso enviado a recepción para ${cuandoPaga} (${horaLlegada} · ${metodoPago}).`
      );
    } catch (err) {
      setNoticeError(err?.message || 'Error al enviar el aviso de pago.');
    } finally {
      setIsSendingNotice(false);
    }
  };

  const handleSaveWeight = async (e) => {
    e.preventDefault();
    if (!member || isSavingWeight) return;
    setWeightError('');
    setWeightMessage('');

    const parsedKg = Number(weightInput);
    if (!Number.isFinite(parsedKg) || parsedKg < 25 || parsedKg > 350) {
      setWeightError('Ingresa un peso válido entre 25 kg y 350 kg.');
      return;
    }

    const parsedHeight = heightInput.trim() !== '' ? Number(heightInput) : null;
    if (parsedHeight !== null && (!Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250)) {
      setWeightError('Ingresa una estatura válida entre 100 cm y 250 cm.');
      return;
    }

    setIsSavingWeight(true);
    try {
      const res = await onSaveWeight?.(
        {
          memberId: member.id,
          pesoKg: Math.round(parsedKg * 10) / 10,
          ...(parsedHeight !== null ? { estaturaCm: Math.round(parsedHeight) } : {}),
          fecha: todayISO,
        },
        portalSession?.portalToken || ''
      );
      if (res && res.ok === false) {
        setWeightError(res.error || 'No se pudo guardar el peso de hoy.');
        return;
      }

      const roundedKg = Math.round(parsedKg * 10) / 10;
      const nextMember = res?.member
        ? sanitizeMemberForClientPortal(res.member)
        : sanitizeMemberForClientPortal({
            ...rawMember,
            ...(parsedHeight !== null ? { estaturaCm: Math.round(parsedHeight) } : {}),
            pesoHistorial: [
              ...(rawMember?.pesoHistorial || []).filter((w) => w.fecha !== todayISO),
              { fecha: todayISO, pesoKg: roundedKg, updated_at: new Date().toISOString() },
            ].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))),
          });

      setRemoteMember(nextMember);
      if (portalSession && nextMember) {
        savePortalSession({ ...portalSession, memberSnapshot: nextMember });
      }
      setWeightMessage(`Peso de hoy (${roundedKg} kg) guardado.`);
    } catch (err) {
      setWeightError(err?.message || 'Error al guardar el peso de hoy.');
    } finally {
      setIsSavingWeight(false);
    }
  };

  const prices = gymConfig?.preciosPlanes || { Mensualidad: 750, Semana: 260 };
  const effectiveGymName =
    String(remoteGym?.nombreGym || gymConfig?.nombreGym || '').trim() || 'Mi Gimnasio';
  const effectiveExitMode = remoteGym?.modoSalida || gymConfig?.modoSalida || 'boton';
  const maxGymCapacity = Math.max(
    1,
    Number(remoteGym?.capacidadMaxima || gymConfig?.capacidadMaxima) || 120
  );
  const currentOccupancyCount = Math.min(
    maxGymCapacity,
    Math.max(
      0,
      Number.isFinite(Number(liveOccupancy))
        ? Number(liveOccupancy)
        : membersList.filter((m) => m.enPiso).length
    )
  );
  const occupancyPct = Math.min(100, Math.round((currentOccupancyCount / maxGymCapacity) * 100));

  if (!member) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] text-[#0A0A0A] flex flex-col justify-between p-4 sm:p-6">
        <div className="w-full max-w-md mx-auto my-auto space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {gymConfig.logoUrl ? (
                <SafeImage
                  src={gymConfig.logoUrl}
                  fallbackLabel={effectiveGymName}
                  className="h-10 w-10 rounded-xl shrink-0"
                />
              ) : (
                <JsoLogo size="sm" />
              )}
              <div className="min-w-0">
                <div className="text-base font-extrabold text-neutral-950 truncate">
                  {effectiveGymName}
                </div>
                <div className="text-xs text-neutral-500">Portal Móvil para Socios · J$O</div>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleLogin}
            className="rounded-2xl border border-neutral-200 bg-white p-6 space-y-4 shadow-sm"
          >
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-500">
                <Smartphone className="h-3.5 w-3.5" /> Portal Móvil de Socios (/mi-gym)
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-neutral-950">
                Mi membresía y rutina
              </h1>
            </div>

            {isOfflineEffective && (
              <div className="rounded-xl border border-neutral-950 border-dashed bg-neutral-100 px-3 py-2 text-xs font-semibold text-neutral-900 flex items-center gap-2">
                <WifiOff className="h-3.5 w-3.5 shrink-0" />
                Modo sin internet: validación con copia local.
              </div>
            )}

            {liveLockStatus.locked && (
              <div
                role="status"
                className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
              >
                Bloqueo activo en <strong>Portal Móvil de Socios (/mi-gym)</strong> para este teléfono: restan{' '}
                <span className="font-mono font-bold">{formatCountdown(liveLockStatus.remainingMs)}</span>.{' '}
                Si buscas el <strong>Panel de Recepción</strong>, accede desde la ruta principal <code>/</code>.
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
              >
                {authError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                Número de WhatsApp
              </label>
              <input
                type="tel"
                value={whatsappInput}
                onChange={(e) => setWhatsappInput(e.target.value)}
                placeholder="Ej. 971 116 0394"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-3 text-base font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
                PIN de 4 dígitos
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-3 text-lg font-mono tracking-widest text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
              <p className="text-[11px] text-neutral-500 mt-1">
                Ingresa el PIN de 4 dígitos asignado en recepción.
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full rounded-xl bg-neutral-950 text-white py-3.5 text-sm font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
            >
              {isLoggingIn ? 'Verificando...' : 'Entrar a mi portal'}
            </button>
          </form>
        </div>
        <footer className="text-center text-xs font-mono text-neutral-500 pt-4">
          {effectiveGymName} · Powered by J$O
        </footer>
      </div>
    );
  }

  const isExpired = member.estadoVencimiento === 'vencido';
  const isExpiring = member.estadoVencimiento === 'por_vencer';

  const planTotalDays =
    member.tarifaHabitual === 'Trimestral'
      ? 90
      : member.tarifaHabitual === 'Semana'
      ? 7
      : member.tarifaHabitual === 'Visita'
      ? 1
      : 30;
  const remainingCycleDays = isExpired ? 0 : Math.max(0, Number(member.diasRestantes) || 0);
  const membershipProgressPct = Math.min(
    100,
    Math.max(0, Math.round((remainingCycleDays / planTotalDays) * 100))
  );

  // Live Gym Stay & Exit Status for this member
  const memberLogsToday = useMemo(
    () =>
      accessLogsList.filter(
        (l) => (l.memberId === member.id || l.socioId === member.id) && l.fecha === todayISO
      ),
    [accessLogsList, member.id, todayISO]
  );
  const latestEntryToday = memberLogsToday.find(
    (l) => l.tipo !== 'salida' && l.tipoEvento !== 'salida' && l.permitido !== false
  );
  const latestExitToday = memberLogsToday.find(
    (l) => l.tipo === 'salida' || l.tipoEvento === 'salida'
  );
  const entryTimeLabel =
    latestEntryToday?.hora ||
    member.ultimaEntradaHora ||
    (member.ultimaVisita && String(member.ultimaVisita).includes('·')
      ? String(member.ultimaVisita).split('·')[1].trim()
      : '') ||
    'Hoy';
  const recordedExitTime = latestExitToday?.hora || member.ultimaSalidaHora || '';
  const recordedStayLabel = latestExitToday?.tiempoEstancia || '';

  const handleToggleDayRest = (dateISO) => {
    if (!onToggleRestDay || !member?.id) return;
    setRestDayFeedback('');
    try {
      const res = onToggleRestDay({ memberId: member.id, fecha: dateISO });
      if (res?.member) {
        const synced = sanitizeMemberForClientPortal(res.member);
        setRemoteMember(synced);
        if (portalSession && synced) {
          savePortalSession({ ...portalSession, memberSnapshot: synced });
        }
      }
      if (res?.message) setRestDayFeedback(res.message);
    } catch (err) {
      setRestDayFeedback(err?.message || 'No se pudo actualizar el día de descanso.');
    }
  };

  const handleSelfExitClick = () => {
    if (!member?.id) return;
    setExitFeedback('');
    try {
      const ok = onPortalSelfExit?.({
        memberId: member.id,
        huellaId: member.huellaId,
        method: 'Salida desde Portal /mi-gym',
      });
      if (ok) {
        const updated = sanitizeMemberForClientPortal({
          ...rawMember,
          enPiso: false,
          ultimaSalidaHora: new Date().toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        setRemoteMember(updated);
        if (portalSession && updated) {
          savePortalSession({ ...portalSession, memberSnapshot: updated });
        }
        setExitFeedback('Salida registrada correctamente (-1 al aforo). ¡Buen entreno!');
      }
    } catch {
      setExitFeedback('No se pudo registrar tu salida en este momento.');
    }
  };

  const weightHistory = useMemo(
    () =>
      (Array.isArray(member.pesoHistorial) ? member.pesoHistorial : [])
        .filter((w) => w && w.fecha && Number(w.pesoKg) > 0)
        .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))),
    [member.pesoHistorial]
  );
  const todayWeightEntry = weightHistory.find((w) => w.fecha === todayISO) || null;
  const latestWeightKg =
    weightHistory.length > 0 ? weightHistory[weightHistory.length - 1].pesoKg : null;
  const previousWeightKg =
    weightHistory.length >= 2 ? weightHistory[weightHistory.length - 2].pesoKg : null;
  const weightDeltaPrevKg =
    latestWeightKg !== null && previousWeightKg !== null
      ? Math.round((Number(latestWeightKg) - Number(previousWeightKg)) * 10) / 10
      : null;
  const heightMeters = Number(member.estaturaCm) > 0 ? Number(member.estaturaCm) / 100 : null;
  const bmiValue =
    latestWeightKg && heightMeters ? (latestWeightKg / (heightMeters * heightMeters)).toFixed(1) : null;

  const recentWeightSeries = weightHistory.slice(-10);
  const weightChartCoords = (() => {
    if (recentWeightSeries.length === 0) return { pointsStr: '', dots: [] };
    const vals = recentWeightSeries.map((w) => Number(w.pesoKg));
    const minW = Math.min(...vals) - 1;
    const maxW = Math.max(...vals) + 1;
    const span = Math.max(2, maxW - minW);
    const width = 320;
    const height = 88;
    const padX = 16;
    const padY = 14;
    const dots = recentWeightSeries.map((w, idx) => {
      const x =
        recentWeightSeries.length === 1
          ? width / 2
          : padX + (idx / (recentWeightSeries.length - 1)) * (width - padX * 2);
      const y = padY + (1 - (Number(w.pesoKg) - minW) / span) * (height - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), fecha: w.fecha, pesoKg: w.pesoKg };
    });
    return {
      pointsStr: dots.map((d) => `${d.x},${d.y}`).join(' '),
      dots,
    };
  })();

  const hasPendingNotice = memberPendingNotices.length > 0;
  const dailyQuote = useMemo(
    () =>
      pickDailyMotivationalQuote(
        remoteGym?.frasesMotivacionales || gymConfig?.frasesMotivacionales,
        quoteOffset
      ),
    [remoteGym?.frasesMotivacionales, gymConfig?.frasesMotivacionales, quoteOffset]
  );
  const goalRecommendations = useMemo(
    () =>
      buildGoalRecommendations({
        objetivo: member?.objetivo,
        notasRecomendacion: member?.notasRecomendacion,
        coachExtras:
          remoteGym?.recomendacionesObjetivo || gymConfig?.recomendacionesObjetivo,
      }),
    [
      member?.objetivo,
      member?.notasRecomendacion,
      remoteGym?.recomendacionesObjetivo,
      gymConfig?.recomendacionesObjetivo,
    ]
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#0A0A0A] pb-12 overflow-x-hidden">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {member.fotoUrl || gymConfig.logoUrl ? (
              <SafeImage
                src={member.fotoUrl || gymConfig.logoUrl}
                fallbackLabel={member.nombre}
                className="h-10 w-10 rounded-xl shrink-0"
              />
            ) : (
              <JsoLogo size="sm" />
            )}
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold text-neutral-950 truncate">
                {member.nombre}
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-600 truncate">
                {effectiveGymName}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {member.enPiso ? (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                  Entrenando ahora · Entrada {entryTimeLabel}
                </span>
                {effectiveExitMode !== 'huella' ? (
                  <button
                    type="button"
                    onClick={handleSelfExitClick}
                    className="min-h-[36px] rounded-lg bg-neutral-950 px-3 py-1 text-xs font-extrabold text-white hover:opacity-90 cursor-pointer"
                  >
                    Ya salí del gym
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-800">
                    · Marca huella al salir
                  </span>
                )}
              </div>
            ) : recordedExitTime ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-neutral-100 px-3 py-1.5 text-xs font-bold text-neutral-700">
                <Clock className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                <span>
                  Salida registrada a las {recordedExitTime}
                  {recordedStayLabel ? ` · ${recordedStayLabel}` : ''}
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {exitFeedback && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
            {exitFeedback}
          </div>
        )}

        {/* 0. Frase Motivacional del Día */}
        {dailyQuote && (
          <section className="rounded-2xl border border-neutral-950 bg-neutral-950 text-white p-4 sm:p-5 flex items-start justify-between gap-3 shadow-xs">
            <div className="space-y-1 min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-300 inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Motivación de hoy
              </div>
              <p className="text-sm sm:text-base font-semibold leading-snug">
                &ldquo;{dailyQuote.texto}&rdquo;
              </p>
              {dailyQuote.autor && (
                <div className="text-[11px] text-neutral-400">— {dailyQuote.autor}</div>
              )}
            </div>
            <button
              type="button"
              aria-label="Cambiar frase motivacional"
              onClick={() => setQuoteOffset((prev) => prev + 1)}
              className="shrink-0 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/10 p-2 text-white hover:bg-white/20 cursor-pointer"
              title="Ver otra frase"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </section>
        )}

        {/* Fila Principal Responsiva: Mobile apilado | Tablet/PC 2 Columnas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-start">
          {/* Columna Izquierda: Estatus de Membresía + Aforo del Gym en Vivo */}
          <div className="space-y-4">
        {/* 1. Estatus y Antigüedad */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Estatus de Membresía
              </div>
              <div
                className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide border ${
                  isExpired
                    ? 'border-red-600 bg-red-600 text-white'
                    : isExpiring
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-neutral-950 bg-neutral-950 text-white'
                }`}
              >
                {isExpired ? 'Membresía Vencida' : isExpiring ? 'Por Vencer' : 'Membresía Activa'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-neutral-500">Antigüedad</div>
              <div className="font-mono text-lg font-extrabold text-neutral-950">
                {member.mesesEnGym || 1} {(member.mesesEnGym || 1) === 1 ? 'mes' : 'meses'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-600">
              <span>Ciclo ({member.tarifaHabitual || 'Mensualidad'})</span>
              <span className="font-mono font-bold text-neutral-950">{membershipProgressPct}% restante</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-neutral-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isExpired ? 'bg-red-500' : isExpiring ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                style={{ width: `${membershipProgressPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-neutral-100">
            <div>
              <div className="text-xs text-neutral-500">Vencimiento</div>
              <div className="font-mono text-sm font-bold text-neutral-950">
                {member.fechaVencimiento}
              </div>
            </div>
            <div>
              <div className="text-xs text-neutral-500">Estado</div>
              <div className="text-sm font-semibold text-neutral-900">
                {isExpired
                  ? `Venció hace ${member.diasVencido || 1} día(s)`
                  : member.diasRestantes === 0
                  ? 'Vence hoy'
                  : `Faltan ${member.diasRestantes ?? 0} días`}
              </div>
            </div>
          </div>

          {/* 4. Voy a renovar / Avisar pago */}
          <button
            type="button"
            disabled={hasPendingNotice}
            onClick={() => {
              if (hasPendingNotice) return;
              setNoticeError('');
              setNoticeMessage('');
              setShowNoticeForm((prev) => !prev);
            }}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 text-white py-3 text-sm font-bold hover:opacity-90 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <BellRing className="h-4 w-4" />
            {hasPendingNotice
              ? 'Ya tienes un aviso pendiente de confirmación'
              : 'Voy a renovar / Avisar pago'}
          </button>

          {noticeError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500 bg-red-50 p-3 text-xs font-semibold text-red-700"
            >
              {noticeError}
            </div>
          )}

          {noticeMessage && (
            <div className="rounded-xl border border-emerald-600 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
              {noticeMessage}
            </div>
          )}

          {hasPendingNotice && !showNoticeForm && (
            <div className="rounded-xl border border-neutral-950 border-dashed bg-neutral-50 p-3 space-y-1">
              <div className="text-xs font-bold text-neutral-950 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Ya tienes un aviso pendiente de confirmación
              </div>
              <div className="text-xs text-neutral-700">
                {memberPendingNotices[0].tarifa} ({formatMXN(memberPendingNotices[0].montoMXN)}) ·{' '}
                <strong>{memberPendingNotices[0].cuandoPaga}</strong> a las{' '}
                <strong>{memberPendingNotices[0].horaLlegada}</strong> (
                {memberPendingNotices[0].metodoPago}). No se activará hasta confirmar tu pago en caja.
              </div>
            </div>
          )}

          {showNoticeForm && !hasPendingNotice && (
            <form
              onSubmit={handleSubmitNotice}
              className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-950">
                Aviso de pago en recepción (sin cargo automático)
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    ¿Cuándo pasas?
                  </label>
                  <select
                    value={cuandoPaga}
                    onChange={(e) => setCuandoPaga(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                  >
                    <option value="Hoy">Hoy</option>
                    <option value="Mañana">Mañana</option>
                    <option value="Esta semana">Esta semana</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Hora aprox.
                  </label>
                  <input
                    type="time"
                    value={horaLlegada}
                    onChange={(e) => setHoraLlegada(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-mono font-bold text-neutral-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Método en recepción
                  </label>
                  <select
                    value={metodoPago}
                    onChange={(e) => setMetodoPago(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Transferencia">Transferencia</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Plan a renovar
                  </label>
                  <select
                    value={tarifaNotice}
                    onChange={(e) => setTarifaNotice(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                  >
                    <option value="Mensualidad">
                      Mensualidad ({formatMXN(prices.Mensualidad || prices.mensualidad || 750)})
                    </option>
                    <option value="Semana">
                      Semana ({formatMXN(prices.Semana || prices.semana || 260)})
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowNoticeForm(false)}
                  className="flex-1 rounded-lg border border-neutral-300 bg-white py-2 text-xs font-semibold text-neutral-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSendingNotice}
                  className="flex-1 rounded-lg bg-neutral-950 text-white py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSendingNotice ? 'Enviando...' : 'Enviar aviso'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 1A. Aforo del Gym en Vivo */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                <Users className="h-4 w-4" /> Aforo del Gym en Vivo
              </h2>
              <p className="text-xs text-neutral-500">
                Consulta cuántas personas están entrenando antes de venir.
              </p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                occupancyPct >= 75
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : occupancyPct >= 45
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
            >
              {occupancyPct >= 75 ? 'Concurrido' : occupancyPct >= 45 ? 'Moderado' : 'Fluido'}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl sm:text-3xl font-black text-neutral-950">
              {currentOccupancyCount}{' '}
              <span className="text-sm font-bold text-neutral-500">/ {maxGymCapacity}</span>
            </span>
            <span className="font-mono text-xs font-bold text-neutral-600">{occupancyPct}% ocupación</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-neutral-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                occupancyPct >= 75
                  ? 'bg-red-600'
                  : occupancyPct >= 45
                  ? 'bg-amber-500'
                  : 'bg-emerald-600'
              }`}
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
        </section>
          </div>

          {/* Columna Derecha: Tu Asistencia + Registro de Peso */}
          <div className="space-y-4">
        {/* 1B. Estadísticas de Asistencia por Huella + Día de Descanso */}
        {attendanceStats && (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3.5 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                  <CalendarCheck className="h-4 w-4" /> Tu Asistencia ({attendanceStats.monthLabel})
                </h2>
                <p className="text-xs text-neutral-500">
                  Sincronizada en tiempo real con Acceso · Toca un día para marcar descanso.
                </p>
              </div>
              {onToggleRestDay && (
                <button
                  type="button"
                  onClick={() => handleToggleDayRest(todayISO)}
                  className="min-h-[38px] rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100 cursor-pointer shrink-0"
                >
                  {(member.diasDescanso || []).includes(todayISO)
                    ? 'Quitar descanso hoy'
                    : 'Marcar hoy Día de descanso'}
                </button>
              )}
            </div>

            {restDayFeedback && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
                {restDayFeedback}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-center">
                <div className="font-mono text-xl font-extrabold text-neutral-950">
                  {attendanceStats.diasEntrenadosMes}
                </div>
                <div className="text-[11px] font-semibold text-neutral-600">Entrenados</div>
              </div>
              <div className="rounded-xl border border-neutral-950 bg-neutral-950 text-white p-3 text-center">
                <div className="font-mono text-xl font-extrabold inline-flex items-center gap-1">
                  <Flame className="h-4 w-4" />
                  {attendanceStats.rachaActual}
                </div>
                <div className="text-[11px] font-semibold text-neutral-300">Racha actual</div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-center">
                <div className="font-mono text-xl font-extrabold text-neutral-950">
                  {attendanceStats.faltasMes}
                </div>
                <div className="text-[11px] font-semibold text-neutral-600">Faltas</div>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 pt-1">
              {attendanceStats.calendarDays.map((cd) => {
                const badgeCls =
                  cd.status === 'asistio'
                    ? 'bg-neutral-950 text-white border-neutral-950'
                    : cd.status === 'falta'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : cd.status === 'descanso_socio'
                    ? 'bg-sky-50 text-sky-900 border-sky-300'
                    : cd.status === 'cerrado'
                    ? 'bg-neutral-100 text-neutral-400 border-neutral-200 opacity-60'
                    : cd.status === 'pendiente'
                    ? 'bg-white text-neutral-950 border-neutral-950 border-dashed'
                    : 'bg-amber-50/70 text-amber-800 border-amber-200';
                const statusTitle =
                  cd.status === 'asistio'
                    ? 'Asistió ✓'
                    : cd.status === 'falta'
                    ? 'Falta (gym abierto — clic para marcar descanso)'
                    : cd.status === 'descanso_socio'
                    ? 'Día de descanso del socio'
                    : cd.status === 'cerrado'
                    ? 'Gym cerrado'
                    : cd.status === 'pendiente'
                    ? 'Hoy'
                    : 'Descanso';
                const canToggleRest =
                  Boolean(onToggleRestDay) && cd.isOpen && cd.status !== 'asistio';
                return canToggleRest ? (
                  <button
                    key={cd.dateISO}
                    type="button"
                    onClick={() => handleToggleDayRest(cd.dateISO)}
                    title={`${cd.dayLabel} ${cd.dateISO}: ${statusTitle}`}
                    className={`rounded-lg border py-1.5 text-center font-mono text-[11px] font-bold cursor-pointer hover:opacity-80 ${badgeCls}`}
                  >
                    {cd.dayNum}
                  </button>
                ) : (
                  <div
                    key={cd.dateISO}
                    title={`${cd.dayLabel} ${cd.dateISO}: ${statusTitle}`}
                    className={`rounded-lg border py-1.5 text-center font-mono text-[11px] font-bold ${badgeCls}`}
                  >
                    {cd.dayNum}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-500 pt-1">
              <span>■ Negro: Asistió</span>
              <span className="text-red-700">□ Rojo: Falta</span>
              <span className="text-sky-800">■ Azul: Descanso</span>
              <span>Gris: Cerrado</span>
            </div>
          </section>
        )}

        {/* 1C. Control de Peso Diario y Estatura */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3.5 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                <Scale className="h-4 w-4" />{' '}
                {todayWeightEntry
                  ? `Peso de hoy: ${todayWeightEntry.pesoKg} kg (editable)`
                  : '¿Quieres registrar tu peso de hoy?'}
              </h2>
              <p className="text-xs text-neutral-500">
                Un registro por día · Estatura:{' '}
                <strong className="text-neutral-900">
                  {member.estaturaCm ? `${member.estaturaCm} cm` : 'Sin definir'}
                </strong>
                {bmiValue ? ` · IMC ${bmiValue}` : ''}
              </p>
            </div>
            {weightDeltaPrevKg !== null && (
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold shrink-0 border ${
                  weightDeltaPrevKg < 0
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : weightDeltaPrevKg > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-neutral-200 bg-neutral-100 text-neutral-700'
                }`}
              >
                {weightDeltaPrevKg > 0 ? `+${weightDeltaPrevKg}` : weightDeltaPrevKg} kg vs anterior
              </span>
            )}
          </div>

          {weightError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500 bg-red-50 p-2.5 text-xs font-semibold text-red-700"
            >
              {weightError}
            </div>
          )}

          {weightMessage && (
            <div className="rounded-xl border border-emerald-600 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900">
              {weightMessage}
            </div>
          )}

          <form onSubmit={handleSaveWeight} className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-5">
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Peso hoy (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min={25}
                max={350}
                value={weightInput}
                onChange={(e) => {
                  setWeightError('');
                  setWeightInput(e.target.value);
                }}
                placeholder="Ej. 74.5"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <div className="col-span-4">
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Estatura (cm)
              </label>
              <input
                type="number"
                min={100}
                max={250}
                value={heightInput}
                onChange={(e) => setHeightInput(e.target.value)}
                placeholder="172"
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSavingWeight}
              className="col-span-3 rounded-xl bg-neutral-950 text-white py-2.5 px-2 text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSavingWeight ? '...' : todayWeightEntry ? 'Editar' : 'Guardar'}
            </button>
          </form>

          {recentWeightSeries.length > 0 && (
            <div className="space-y-2 pt-1 border-t border-neutral-100">
              <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
                <span className="inline-flex items-center gap-1">
                  <Activity className="h-3.5 w-3.5" /> Evolución reciente
                </span>
                <span>{weightHistory.length} registro(s)</span>
              </div>
              <svg
                viewBox="0 0 320 88"
                className="w-full h-22 rounded-xl border border-neutral-200 bg-neutral-50"
                role="img"
                aria-label="Gráfica de evolución de peso"
              >
                {weightChartCoords.dots.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#0A0A0A"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={weightChartCoords.pointsStr}
                  />
                )}
                {weightChartCoords.dots.map((dot) => (
                  <g key={dot.fecha}>
                    <circle cx={dot.x} cy={dot.y} r="4" fill="#0A0A0A" />
                    <text
                      x={dot.x}
                      y={dot.y - 7}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#0A0A0A"
                      fontFamily="ui-monospace, monospace"
                    >
                      {dot.pesoKg}
                    </text>
                  </g>
                ))}
              </svg>
              <div className="flex flex-wrap gap-1.5">
                {[...recentWeightSeries].reverse().slice(0, 4).map((w) => (
                  <span
                    key={w.fecha}
                    className="rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1 font-mono text-[11px] text-neutral-700"
                  >
                    {w.fecha}: <strong className="text-neutral-950">{w.pesoKg} kg</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
          </div>
        </div>

        {/* Resumen Semanal y Recomendaciones en Grid PC / Apilado Móvil */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
        {/* 1D. Resumen Semanal */}
        {weeklySummary && (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                  <BarChart3 className="h-4 w-4" /> Resumen Semanal
                </h2>
                <p className="text-xs text-neutral-500">
                  Últimos 7 días · Basado en check-ins reales y ejercicios completados.
                </p>
              </div>
              {weeklySummary.pesoActualKg !== null && (
                <div className="text-right font-mono">
                  <div className="text-sm font-extrabold text-neutral-950">
                    {weeklySummary.pesoActualKg} kg
                  </div>
                  <div className="text-[11px] font-semibold text-neutral-500">
                    {weeklySummary.deltaPesoSemanaKg === null
                      ? 'Sin cambio'
                      : `${weeklySummary.deltaPesoSemanaKg > 0 ? '+' : ''}${weeklySummary.deltaPesoSemanaKg} kg sem.`}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="font-mono text-lg font-extrabold text-neutral-950">
                  {weeklySummary.diasEntrenadosSemana}
                </div>
                <div className="text-[11px] font-semibold text-neutral-600">
                  Días entrenados / {weeklySummary.faltasSemana} faltas
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                <div className="font-mono text-lg font-extrabold text-emerald-900">
                  {weeklySummary.ejerciciosHechosSemana}
                </div>
                <div className="text-[11px] font-semibold text-emerald-800">Hechos</div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                <div className="font-mono text-lg font-extrabold text-neutral-950">
                  {weeklySummary.ejerciciosSaltadosSemana}
                </div>
                <div className="text-[11px] font-semibold text-neutral-600">Saltados</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Frecuencia muscular real esta semana
              </div>
              {weeklySummary.frecuenciaMuscular.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Marca tus ejercicios con <strong>Hecho ✓</strong> para ver cuántas veces trabajaste cada músculo.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {weeklySummary.frecuenciaMuscular.map((item) => (
                    <span
                      key={item.grupo}
                      className="rounded-full border border-neutral-950 bg-neutral-950 text-white px-2.5 py-1 text-[11px] font-bold font-mono"
                    >
                      {item.etiqueta}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* 1E. Recomendaciones inteligentes según objetivo del socio */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                <Target className="h-4 w-4" /> Recomendaciones para tu meta
              </h2>
              <p className="text-xs font-semibold text-neutral-700 mt-0.5">
                {goalRecommendations.tituloMeta}
              </p>
              <p className="text-xs text-neutral-500">{goalRecommendations.subtitulo}</p>
            </div>
            <span className="shrink-0 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-neutral-800">
              {goalRecommendations.objetivoActual}
            </span>
          </div>

          <ul className="space-y-1.5">
            {goalRecommendations.tips.map((tip, idx) => (
              <li
                key={`goal-tip-${idx}`}
                className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 flex items-start gap-2"
              >
                <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full bg-neutral-950 text-white text-[10px] font-bold flex items-center justify-center">
                  {idx + 1}
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>

          {(goalRecommendations.extraGymNote || goalRecommendations.extraMemberNote) && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 space-y-1 text-xs text-emerald-950">
              <div className="font-extrabold">Nota extra de tu Coach / Gimnasio</div>
              {goalRecommendations.extraGymNote && <p>{goalRecommendations.extraGymNote}</p>}
              {goalRecommendations.extraMemberNote && <p>{goalRecommendations.extraMemberNote}</p>}
            </div>
          )}
        </section>
        </div>

        {/* 2. Rutina del Mes interactiva */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3.5">
          {attendanceStats?.missedLastWorkout && (
            <div className="rounded-xl border border-neutral-950 bg-neutral-50 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-neutral-950 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  Notamos que no pudiste entrenar el {attendanceStats.missedLastWorkout.dayLabel} (
                  {attendanceStats.missedLastWorkout.dateISO}). ¿Cómo prefieres continuar hoy?
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectRoutineAdjustment('recuperar')}
                  className={`text-left rounded-xl border p-2.5 text-xs transition cursor-pointer ${
                    routineAdjustmentMode === 'recuperar'
                      ? 'border-neutral-950 bg-neutral-950 text-white font-semibold'
                      : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950'
                  }`}
                >
                  <strong>Opción A (Recuperar):</strong> Hacer hoy la rutina del{' '}
                  {attendanceStats.missedLastWorkout.dayLabel} y recorrer el resto de la semana.
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectRoutineAdjustment('normal')}
                  className={`text-left rounded-xl border p-2.5 text-xs transition cursor-pointer ${
                    routineAdjustmentMode !== 'recuperar'
                      ? 'border-neutral-950 bg-neutral-950 text-white font-semibold'
                      : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950'
                  }`}
                >
                  <strong>Opción B (Continuar normal):</strong> Saltar el día que faltaste y hacer
                  directamente la rutina de hoy.
                </button>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
                <Dumbbell className="h-4 w-4" /> Tu Rutina del Mes
              </h2>
              <p className="text-xs text-neutral-500">
                Marca los ejercicios conforme completes tu entrenamiento.
              </p>
            </div>
            <span className="font-mono text-xs font-bold rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1">
              {doneCount}/{activeExercises.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {monthlyDays.map((d) => {
              const active = d.dayKey === activeDayPlan?.dayKey;
              return (
                <button
                  key={d.dayKey}
                  type="button"
                  onClick={() => setSelectedDayKey(d.dayKey)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                    active
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-200 bg-white text-neutral-700'
                  }`}
                >
                  {d.dayLabel.slice(0, 3)}
                </button>
              );
            })}
          </div>

          {activeDayPlan && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                {activeDayPlan.dayLabel} — {activeDayPlan.focusLabel}
                {activeDayPlan.adjustedFrom ? ` (Recuperado: ${activeDayPlan.adjustedFrom})` : ''}
              </div>

              {activeExercises.map((ex, idx) => {
                const exName = ex.machine?.nombre || ex.ejercicio;
                const key = ex.uid || ex.machine?.id || `${activeDayPlan.dayKey}-${idx}`;
                const status = getExerciseStatus(ex, activeDayPlan.dayKey);
                const canonicalMuscle = normalizeCanonicalMuscleGroup(
                  ex.machine?.zonaMuscular || activeDayPlan.focusLabel,
                  exName
                );
                const isDone = status === 'hecho';
                const isSkipped = status === 'saltado';
                return (
                  <div
                    key={key}
                    className={`w-full rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 transition ${
                      isDone
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : isSkipped
                        ? 'border-amber-300 bg-amber-50 text-neutral-900'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-950'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            isDone
                              ? 'border-white/30 bg-white/10 text-white'
                              : 'border-neutral-300 bg-white text-neutral-700'
                          }`}
                        >
                          {canonicalMuscle}
                        </span>
                        <div className={`text-sm font-bold ${isDone ? 'line-through opacity-90' : ''}`}>
                          {idx + 1}. {exName}
                        </div>
                      </div>
                      <div className={`text-xs mt-1 ${isDone ? 'text-neutral-300' : 'text-neutral-600'}`}>
                        {ex.series} series × {ex.reps}
                        {ex.descansoSeg > 0 ? ` · ${ex.descansoSeg}s desc.` : ''}
                      </div>
                      {(ex.notas || ex.aiNote) && (
                        <div className={`text-[11px] mt-1 ${isDone ? 'text-neutral-300' : 'text-neutral-500'}`}>
                          {ex.notas || ex.aiNote}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLogExerciseStatus(ex, activeDayPlan, 'hecho')}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isDone
                            ? 'border-white bg-white text-neutral-950'
                            : 'border-neutral-950 bg-neutral-950 text-white hover:opacity-90'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" /> Hecho ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLogExerciseStatus(ex, activeDayPlan, 'saltado')}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                          isSkipped
                            ? 'border-amber-700 bg-amber-600 text-white'
                            : isDone
                            ? 'border-white/30 bg-transparent text-white hover:bg-white/10'
                            : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-950'
                        }`}
                      >
                        <X className="h-3.5 w-3.5" /> Me lo salté ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2B. Priorizar músculo / Aumentar frecuencia (F2 / F3 / F4) */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-3.5">
          <div>
            <h2 className="text-base font-extrabold text-neutral-950 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" /> Priorizar un músculo / Aumentar frecuencia
            </h2>
            <p className="text-xs text-neutral-500">
              Ajusta tu volumen semanal con seguridad científica (F2, F3 o solicitud especial F4).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Músculo a priorizar
              </label>
              <select
                value={priorityMuscle}
                onChange={(e) => {
                  setPriorityMuscle(e.target.value);
                  setFreqErrorMsg('');
                  setFreqStatusMsg('');
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
              >
                {PORTAL_MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Frecuencia semanal deseada
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[2, 3, 4].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setPriorityFreq(f);
                      setFreqErrorMsg('');
                      setFreqStatusMsg('');
                    }}
                    className={`rounded-xl border py-2 text-xs font-extrabold transition cursor-pointer ${
                      priorityFreq === f
                        ? f === 4
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-950'
                    }`}
                  >
                    F{f} ({f}x)
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 space-y-1.5 text-xs">
            <div className="font-bold text-neutral-950">{frequencyEvaluation.tierLabel}</div>
            <div className="text-neutral-700">{frequencyEvaluation.weeklyVolumeText}</div>
            <div className="text-neutral-600">
              Días distribuidos:{' '}
              <strong className="text-neutral-950">
                {frequencyEvaluation.selectedDayKeys
                  .map((k) => WEEKDAY_LABELS[k] || k)
                  .join(', ')}
              </strong>{' '}
              ({frequencyEvaluation.seriesPerSession} series/sesión · {frequencyEvaluation.weeklyTotalSeries} series/sem)
            </div>
          </div>

          {frequencyEvaluation.warning && (
            <div
              role="alert"
              className="rounded-xl border border-amber-500 bg-amber-50 p-3 text-xs font-semibold text-amber-900 flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{frequencyEvaluation.warning}</span>
            </div>
          )}

          {freqErrorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500 bg-red-50 p-2.5 text-xs font-semibold text-red-700"
            >
              {freqErrorMsg}
            </div>
          )}

          {freqStatusMsg && (
            <div className="rounded-xl border border-emerald-600 bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-900">
              {freqStatusMsg}
            </div>
          )}

          <input
            type="text"
            value={freqNote}
            onChange={(e) => setFreqNote(e.target.value)}
            placeholder="Nota opcional para tu Coach (ej. quiero enfocar fuerza o hipertrofia)..."
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {frequencyEvaluation.canAutoApply && (
              <button
                type="button"
                disabled={isSubmittingFreq}
                onClick={() => handleFrequencySubmit(true)}
                className="rounded-xl border border-neutral-950 bg-white px-3 py-2.5 text-xs font-extrabold text-neutral-950 hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
              >
                Aplicar F{frequencyEvaluation.frequency} automáticamente
              </button>
            )}
            <button
              type="button"
              disabled={isSubmittingFreq}
              onClick={() => handleFrequencySubmit(false)}
              className={`rounded-xl bg-neutral-950 text-white px-3 py-2.5 text-xs font-extrabold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                !frequencyEvaluation.canAutoApply ? 'sm:col-span-2' : ''
              }`}
            >
              <Send className="h-3.5 w-3.5" /> Pedirle este ajuste a mi Coach
            </button>
          </div>

          {memberFrequencyRequests.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-neutral-100">
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Tus solicitudes enviadas al Coach
              </div>
              {memberFrequencyRequests.slice(0, 3).map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-neutral-950">
                      {req.muscle} · F{req.frequency}
                    </span>
                    <span className="text-neutral-500"> · {req.coachAsignado}</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      req.estado === 'aprobada'
                        ? 'bg-emerald-100 text-emerald-900'
                        : req.estado === 'rechazada'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {req.estado}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Coach Asignado */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-center shrink-0">
              <UserCheck className="h-5 w-5 text-neutral-950" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-neutral-500">Tu Coach Asignado</div>
              <div className="text-sm font-extrabold text-neutral-950 truncate">{coachNombre}</div>
            </div>
          </div>

          <a
            href={coachWaHref}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-3 py-2 text-xs font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white transition"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Asesoría
          </a>
        </section>
      </main>
    </div>
  );
}

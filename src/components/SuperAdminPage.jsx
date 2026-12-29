import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Crown,
  Dumbbell,
  ExternalLink,
  Film,
  Image as ImageIcon,
  KeyRound,
  LifeBuoy,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  deleteCommunityCommentInCloud,
  deleteCommunityPostAsSuperAdminInCloud,
  deleteGlobalSponsoredPostInCloud,
  deleteGymCoachInCloud,
  deleteMemberRoutineInCloud,
  ensureValidUuid,
  fetchAllCommunityForModerationInCloud,
  fetchGlobalSponsoredPostsFromCloud,
  fetchGymExercisesFromCloud,
  fetchSuperAdminDashboardDataFromCloud,
  fetchSupportTicketsFromCloud,
  getSupabaseClient,
  isGymSubscriptionBlocked,
  provisionNewGymSaasInCloud,
  signInSuperAdminWithSupabase,
  updateGymStatusAndExpiryInCloud,
  updateMemberPrivilegesInCloud,
  updateSupportTicketReplyInCloud,
  updateUserPhoneAndPinInCloud,
  uploadAnnouncementImagesToStorage,
  uploadExerciseAnimationToStorage,
  upsertGlobalSponsoredPostInCloud,
  upsertGymExerciseInCloud,
  upsertMemberRoutineInCloud,
  upsertSeasonRouletteSuperAdminInCloud,
  verifySuperAdminByEmailInCloud,
} from '../services/syncEngine';
import { getMexicoDateString } from '../utils/memberEnrich';
import { slugifyGymName } from '../utils/tenantRouting';
import BlackHorseLogo from './BlackHorseLogo';

const AVAILABLE_SKINS = [
  { id: 'gold_champion', label: 'Gold Champion (Corona Dorada)', badge: '👑 VIP' },
  { id: 'obsidian_vip', label: 'Obsidian VIP (Negro Carbón Elite)', badge: '🖤 VIP' },
  { id: 'blood_crimson', label: 'Blood Crimson (Rojo Black Horse Pro)', badge: '🔥 PRO' },
  { id: 'black_horse_pro', label: 'Black Horse Pro Edition', badge: '⚡ PRO' },
];

export default function SuperAdminPage({ onEnterGymAsOwner, onExitToPublicLogin }) {
  const [authChecking, setAuthChecking] = useState(true);
  const [authorizedEmail, setAuthorizedEmail] = useState('');
  const [authorizedMember, setAuthorizedMember] = useState(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState('gyms'); // 'gyms' | 'users' | 'routines' | 'seasons' | 'support'
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [gyms, setGyms] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [roulettes, setRoulettes] = useState([]);
  const [members, setMembers] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [checkinsToday, setCheckinsToday] = useState([]);
  const [machines, setMachines] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [exercises, setExercises] = useState([]);

  // Editor de suscripción / dueño por gimnasio
  const [editingGym, setEditingGym] = useState(null);
  const [gymEditExpiry, setGymEditExpiry] = useState('');
  const [gymEditPlan, setGymEditPlan] = useState('Pro Mensual');
  const [gymEditOwnerName, setGymEditOwnerName] = useState('');
  const [gymEditOwnerPhone, setGymEditOwnerPhone] = useState('');
  const [isSavingGymEdit, setIsSavingGymEdit] = useState(false);

  // Pestaña Usuarios y NIPs
  const [usersGymFilter, setUsersGymFilter] = useState('all');
  const [usersRoleFilter, setUsersRoleFilter] = useState('all'); // 'all' | 'members' | 'coaches'
  const [usersSearch, setUsersSearch] = useState('');
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [editingUserEntry, setEditingUserEntry] = useState(null);
  const [userEditPhone, setUserEditPhone] = useState('');
  const [userEditPin, setUserEditPin] = useState('');
  const [isSavingUserEdit, setIsSavingUserEdit] = useState(false);
  const [confirmDeleteCoachId, setConfirmDeleteCoachId] = useState('');
  const [isDeletingCoachId, setIsDeletingCoachId] = useState('');

  // Inspección / Edición / Clonación de rutina seleccionada
  const [selectedRoutine, setSelectedRoutine] = useState(null);
  const [routineDraft, setRoutineDraft] = useState(null);
  const [routineCoachManualMode, setRoutineCoachManualMode] = useState(false);
  const [routineActiveDayIdx, setRoutineActiveDayIdx] = useState(0);
  const [routineCloneMemberQuery, setRoutineCloneMemberQuery] = useState('');
  const [routineCloneTargetId, setRoutineCloneTargetId] = useState('');
  const [routineExerciseSearch, setRoutineExerciseSearch] = useState('');
  const [isSavingRoutineModal, setIsSavingRoutineModal] = useState(false);
  const [confirmDeleteRoutine, setConfirmDeleteRoutine] = useState(false);
  const [isDeletingRoutine, setIsDeletingRoutine] = useState(false);

  // Soporte (Tickets)
  const [ticketStatusFilter, setTicketStatusFilter] = useState('Todos');
  const [ticketStatusDrafts, setTicketStatusDrafts] = useState({});
  const [ticketReplyDrafts, setTicketReplyDrafts] = useState({});

  // Temporadas / streak_roulettes (Premios)
  const [seasonIdDraft, setSeasonIdDraft] = useState('');
  const [seasonGymDraft, setSeasonGymDraft] = useState('default');
  const [seasonLabelDraft, setSeasonLabelDraft] = useState('T01');
  const [seasonTitleDraft, setSeasonTitleDraft] = useState('Temporada Black Horse');
  const [seasonPrizeDraft, setSeasonPrizeDraft] = useState('Bote de Proteína + Mes Gratis');
  const [seasonDescDraft, setSeasonDescDraft] = useState('');
  const [seasonImgDraft, setSeasonImgDraft] = useState('');
  const [seasonDateDraft, setSeasonDateDraft] = useState(() => {
    const d = new Date(Date.now() + 30 * 86400000);
    return d.toISOString().slice(0, 16);
  });
  const [seasonMinStreakDraft, setSeasonMinStreakDraft] = useState(5);
  const [seasonStatusDraft, setSeasonStatusDraft] = useState('activa');
  const [isUploadingPrizeImg, setIsUploadingPrizeImg] = useState(false);

  // Alta/edición de sucursal
  const [showGymForm, setShowGymForm] = useState(false);
  const [gymIdDraft, setGymIdDraft] = useState('');
  const [gymNameDraft, setGymNameDraft] = useState('');
  const [gymSlugDraft, setGymSlugDraft] = useState('');
  const [gymCityDraft, setGymCityDraft] = useState('');
  const [gymStateDraft, setGymStateDraft] = useState('Oaxaca');
  const [gymOwnerDraft, setGymOwnerDraft] = useState('');
  const [gymPhoneDraft, setGymPhoneDraft] = useState('');
  const [gymPlanDraft, setGymPlanDraft] = useState('Pro Mensual');
  const [gymStatusDraft, setGymStatusDraft] = useState('active');
  const [gymExpiryDraft, setGymExpiryDraft] = useState(() => {
    const d = new Date(`${getMexicoDateString()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  // Inspección de rutinas + Gestor de Videos de Ejercicios
  const [routineGymFilter, setRoutineGymFilter] = useState('all');
  const [routineSearch, setRoutineSearch] = useState('');
  const [routinesSubTab, setRoutinesSubTab] = useState('routines'); // 'routines' | 'videos'
  const [exerciseVideoSearch, setExerciseVideoSearch] = useState('');
  const [exerciseVideoFilter, setExerciseVideoFilter] = useState('all'); // 'all' | 'with_video' | 'no_video'
  const [uploadingExerciseId, setUploadingExerciseId] = useState('');
  const [editingExerciseUrlId, setEditingExerciseUrlId] = useState('');
  const [exerciseUrlDraft, setExerciseUrlDraft] = useState('');
  const [isRefreshingExercises, setIsRefreshingExercises] = useState(false);

  // Visor de foto con zoom y privilegios VIP integrados en ficha de usuario
  const [photoZoomUrl, setPhotoZoomUrl] = useState('');
  const [photoZoomName, setPhotoZoomName] = useState('');
  const [photoZoomScale, setPhotoZoomScale] = useState(1);
  const lastPhotoTapRef = useRef(0);

  const [vipMaxRoutinesDraft, setVipMaxRoutinesDraft] = useState(1);
  const [vipSkinsDraft, setVipSkinsDraft] = useState([]);
  const [vipActiveSkinDraft, setVipActiveSkinDraft] = useState('');
  const [vipExcludeRankingDraft, setVipExcludeRankingDraft] = useState(false);
  const [isSavingVipPrivileges, setIsSavingVipPrivileges] = useState(false);
  const [vipDetailFeedback, setVipDetailFeedback] = useState('');

  // Pestaña Muro: Anuncios patrocinados globales + Moderación de comunidad
  const [wallSubTab, setWallSubTab] = useState('sponsored'); // 'sponsored' | 'moderation'
  const [sponsoredPosts, setSponsoredPosts] = useState([]);
  const [moderationPosts, setModerationPosts] = useState([]);
  const [moderationComments, setModerationComments] = useState([]);
  const [moderationGymFilter, setModerationGymFilter] = useState('all');
  const [moderationKindFilter, setModerationKindFilter] = useState('all'); // 'all' | 'anonymous' | 'posts' | 'comments'
  const [isLoadingWallAdmin, setIsLoadingWallAdmin] = useState(false);
  const [sponsoredIdDraft, setSponsoredIdDraft] = useState('');
  const [sponsoredSponsorDraft, setSponsoredSponsorDraft] = useState('');
  const [sponsoredTitleDraft, setSponsoredTitleDraft] = useState('');
  const [sponsoredDescDraft, setSponsoredDescDraft] = useState('');
  const [sponsoredImageDraft, setSponsoredImageDraft] = useState('');
  const [sponsoredCtaLabelDraft, setSponsoredCtaLabelDraft] = useState('Ver promoción');
  const [sponsoredCtaUrlDraft, setSponsoredCtaUrlDraft] = useState('');
  const [sponsoredAllGymsDraft, setSponsoredAllGymsDraft] = useState(true);
  const [sponsoredTargetGymsDraft, setSponsoredTargetGymsDraft] = useState([]);
  const [sponsoredStartsAtDraft, setSponsoredStartsAtDraft] = useState('');
  const [sponsoredEndsAtDraft, setSponsoredEndsAtDraft] = useState('');
  const [sponsoredActiveDraft, setSponsoredActiveDraft] = useState(true);
  const [isSavingSponsored, setIsSavingSponsored] = useState(false);
  const [isUploadingSponsoredImg, setIsUploadingSponsoredImg] = useState(false);

  const loadWallAdminData = useCallback(async () => {
    setIsLoadingWallAdmin(true);
    try {
      const [spRes, modRes] = await Promise.all([
        fetchGlobalSponsoredPostsFromCloud({ activeOnly: false }),
        fetchAllCommunityForModerationInCloud({
          gymId: moderationGymFilter === 'all' ? undefined : moderationGymFilter,
          limit: 60,
        }),
      ]);
      if (spRes?.ok) {
        setSponsoredPosts(spRes.posts || []);
      }
      if (modRes?.ok) {
        setModerationPosts(modRes.posts || []);
        setModerationComments(modRes.comments || []);
      }
    } finally {
      setIsLoadingWallAdmin(false);
    }
  }, [moderationGymFilter]);

  useEffect(() => {
    if (authorizedEmail && activeTab === 'wall') {
      loadWallAdminData();
    }
  }, [authorizedEmail, activeTab, loadWallAdminData]);

  const resetSponsoredForm = () => {
    setSponsoredIdDraft('');
    setSponsoredSponsorDraft('');
    setSponsoredTitleDraft('');
    setSponsoredDescDraft('');
    setSponsoredImageDraft('');
    setSponsoredCtaLabelDraft('Ver promoción');
    setSponsoredCtaUrlDraft('');
    setSponsoredAllGymsDraft(true);
    setSponsoredTargetGymsDraft([]);
    setSponsoredStartsAtDraft('');
    setSponsoredEndsAtDraft('');
    setSponsoredActiveDraft(true);
  };

  const handleUploadSponsoredImage = async (e) => {
    const file = e.target?.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingSponsoredImg(true);
    setErrorMsg('');
    try {
      const up = await uploadAnnouncementImagesToStorage([file], 'sponsored-global');
      if (up?.ok && up.urls?.[0]) {
        setSponsoredImageDraft(up.urls[0]);
        setFeedback('Imagen del anuncio subida ✓');
      } else {
        setErrorMsg(up?.errorMessage || 'No se pudo subir la imagen.');
      }
    } finally {
      setIsUploadingSponsoredImg(false);
    }
  };

  const handleSaveSponsoredPost = async (e) => {
    e.preventDefault();
    if (isSavingSponsored) return;
    if (!sponsoredSponsorDraft.trim() || !sponsoredTitleDraft.trim()) {
      setErrorMsg('Escribe al menos el nombre del negocio y el título del anuncio.');
      return;
    }
    setIsSavingSponsored(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await upsertGlobalSponsoredPostInCloud({
        id: sponsoredIdDraft || undefined,
        sponsor_name: sponsoredSponsorDraft.trim(),
        title: sponsoredTitleDraft.trim(),
        description: sponsoredDescDraft.trim(),
        image_url: sponsoredImageDraft.trim(),
        cta_label: sponsoredCtaLabelDraft.trim(),
        cta_url: sponsoredCtaUrlDraft.trim(),
        target_gym_ids: sponsoredAllGymsDraft ? [] : sponsoredTargetGymsDraft,
        starts_at: sponsoredStartsAtDraft || null,
        ends_at: sponsoredEndsAtDraft || null,
        active: sponsoredActiveDraft,
      });
      if (!res?.ok) {
        setErrorMsg(res?.message || 'Error guardando anuncio patrocinado.');
        return;
      }
      setFeedback(res.message || 'Anuncio patrocinado guardado ✓');
      resetSponsoredForm();
      await loadWallAdminData();
    } finally {
      setIsSavingSponsored(false);
    }
  };

  const handleToggleSponsoredActive = async (ad) => {
    if (!ad?.id) return;
    setErrorMsg('');
    const res = await upsertGlobalSponsoredPostInCloud({
      ...ad,
      active: !ad.active,
    });
    if (!res?.ok) {
      setErrorMsg(res?.message || 'No se pudo cambiar el estado del anuncio.');
      return;
    }
    setFeedback(!ad.active ? 'Anuncio activado ✓' : 'Anuncio pausado ✓');
    await loadWallAdminData();
  };

  const handleDeleteSponsoredPost = async (ad) => {
    if (!ad?.id) return;
    setErrorMsg('');
    const res = await deleteGlobalSponsoredPostInCloud(ad.id);
    if (!res?.ok) {
      setErrorMsg(res?.message || 'No se pudo eliminar anuncio.');
      return;
    }
    if (sponsoredIdDraft === ad.id) resetSponsoredForm();
    setFeedback(res.message || 'Anuncio eliminado ✓');
    await loadWallAdminData();
  };

  const handleDeleteModerationItem = async (kind, item) => {
    if (!item?.id) return;
    setErrorMsg('');
    const res =
      kind === 'comment'
        ? await deleteCommunityCommentInCloud(item.id)
        : await deleteCommunityPostAsSuperAdminInCloud(item.id);
    if (!res?.ok) {
      setErrorMsg(res?.message || 'No se pudo eliminar contenido.');
      return;
    }
    setFeedback(res.message || 'Contenido eliminado ✓');
    if (kind === 'comment') {
      setModerationComments((prev) => prev.filter((c) => c.id !== item.id));
    } else {
      setModerationPosts((prev) => prev.filter((p) => p.id !== item.id));
    }
  };

  const loadDashboard = useCallback(async () => {
    setIsLoadingData(true);
    setErrorMsg('');
    try {
      const res = await fetchSuperAdminDashboardDataFromCloud();
      if (!res.ok) {
        setErrorMsg(res.message || 'Error cargando datos de Super Admin.');
        return;
      }
      setGyms(res.gyms || []);
      setRoutines(res.routines || []);
      setRoulettes(res.roulettes || []);
      setMembers(res.members || []);
      setCoaches(res.coaches || []);
      setCheckinsToday(res.checkinsToday || []);
      setMachines(res.machines || []);
      setTickets(res.tickets || []);
      setExercises(res.exercises || []);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    if (!client) {
      setAuthChecking(false);
      return undefined;
    }
    client.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const email = data?.session?.user?.email;
        if (!email) {
          setAuthChecking(false);
          return;
        }
        const check = await verifySuperAdminByEmailInCloud(email);
        if (!active) return;
        if (check.authorized) {
          setAuthorizedEmail(email);
          setAuthorizedMember(check.member || null);
          loadDashboard();
        } else {
          await client.auth.signOut().catch(() => {});
        }
        setAuthChecking(false);
      })
      .catch(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (!authorizedEmail) return undefined;
    const client = getSupabaseClient();
    if (!client) return undefined;
    let active = true;
    const refreshTicketsOnly = () => {
      fetchSupportTicketsFromCloud()
        .then((res) => {
          if (active && res?.ok && Array.isArray(res.tickets)) {
            setTickets(res.tickets);
          }
        })
        .catch(() => {});
    };
    const channel = client
      .channel('superadmin-support-tickets-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_tickets' },
        () => {
          refreshTicketsOnly();
        }
      )
      .subscribe();
    const intervalId = setInterval(refreshTicketsOnly, 30000);
    return () => {
      active = false;
      clearInterval(intervalId);
      try {
        client.removeChannel(channel);
      } catch {
        // ignore
      }
    };
  }, [authorizedEmail]);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setAuthError('');
    setIsLoggingIn(true);
    try {
      const res = await signInSuperAdminWithSupabase({
        email: emailInput.trim(),
        password: passwordInput,
      });
      if (!res.ok) {
        setAuthError(res.message || 'Acceso denegado.');
        return;
      }
      setAuthorizedEmail(res.email || emailInput.trim());
      setAuthorizedMember(res.member || null);
      setPasswordInput('');
      await loadDashboard();
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    setAuthorizedEmail('');
    setAuthorizedMember(null);
    onExitToPublicLogin?.();
  };

  const gymNameById = useMemo(() => {
    const map = new Map();
    gyms.forEach((g) => {
      map.set(String(g.id || g.gym_id), g.name || g.nombreGym || g.id);
    });
    if (!map.has('default')) map.set('default', 'Black Horse Principal');
    return map;
  }, [gyms]);

  const gymSubscriptionStats = useMemo(() => {
    const todayMexico = getMexicoDateString();
    const todayMs = new Date(`${todayMexico}T12:00:00`).getTime();
    let activeCount = 0;
    let expiringSoonCount = 0;
    let blockedOrExpiredCount = 0;

    for (const g of gyms) {
      const blocked = isGymSubscriptionBlocked(g, todayMexico);
      if (blocked) {
        blockedOrExpiredCount += 1;
        continue;
      }
      activeCount += 1;
      const expISO = String(g.expires_at || g.vigenciaISO || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(expISO)) {
        const expMs = new Date(`${expISO}T12:00:00`).getTime();
        const diffDays = Math.round((expMs - todayMs) / 86400000);
        if (diffDays >= 0 && diffDays <= 7) {
          expiringSoonCount += 1;
        }
      }
    }
    return { activeCount, expiringSoonCount, blockedOrExpiredCount };
  }, [gyms]);

  const checkinsCountByGym = useMemo(() => {
    const map = new Map();
    for (const c of checkinsToday) {
      const gid = String(c?.gym_id || 'default');
      map.set(gid, (map.get(gid) || 0) + 1);
    }
    return map;
  }, [checkinsToday]);

  const membersCountByGym = useMemo(() => {
    const map = new Map();
    for (const m of members) {
      const gid = String(m?.gym_id || 'default');
      map.set(gid, (map.get(gid) || 0) + 1);
    }
    return map;
  }, [members]);

  const damagedMachines = useMemo(
    () =>
      machines.filter(
        (m) =>
          m.is_active === false ||
          /mantenimiento|fuera de servicio/i.test(String(m.status || '')) ||
          Boolean(String(m.issue_note || '').trim())
      ),
    [machines]
  );

  const damagedCountByGym = useMemo(() => {
    const map = new Map();
    for (const m of damagedMachines) {
      const gid = String(m?.gym_id || 'default');
      map.set(gid, (map.get(gid) || 0) + 1);
    }
    return map;
  }, [damagedMachines]);

  const openTicketsCount = useMemo(
    () =>
      tickets.filter(
        (t) => !['Resuelto', 'Atendido'].includes(String(t?.status || 'Abierto'))
      ).length,
    [tickets]
  );

  const exercisesWithVideoCount = useMemo(
    () => exercises.filter((ex) => Boolean(String(ex?.animation_url || '').trim())).length,
    [exercises]
  );

  const filteredExercisesForVideos = useMemo(() => {
    const q = String(exerciseVideoSearch || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return exercises.filter((ex) => {
      if (!ex || ex.is_active === false) return false;
      const hasVideo = Boolean(String(ex.animation_url || '').trim());
      if (exerciseVideoFilter === 'with_video' && !hasVideo) return false;
      if (exerciseVideoFilter === 'no_video' && hasVideo) return false;
      if (!q) return true;
      const hay = `${ex.name || ''} ${ex.muscle_group || ''} ${ex.equipment_type || ''}`
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [exercises, exerciseVideoSearch, exerciseVideoFilter]);

  const handleRefreshExercisesCatalog = async () => {
    setIsRefreshingExercises(true);
    setErrorMsg('');
    try {
      const res = await fetchGymExercisesFromCloud('default');
      if (res.ok) {
        setExercises(res.exercises || []);
      } else {
        setErrorMsg('No se pudo recargar el catálogo de ejercicios.');
      }
    } finally {
      setIsRefreshingExercises(false);
    }
  };

  const handleSaveExerciseAnimationUrl = async (ex, rawNextUrl) => {
    if (!ex?.id) return;
    const cleanUrl = String(rawNextUrl || '').trim();
    setUploadingExerciseId(String(ex.id));
    setErrorMsg('');
    setFeedback('');
    try {
      const saveRes = await upsertGymExerciseInCloud({
        ...ex,
        animation_url: cleanUrl || null,
      });
      if (!saveRes.ok) {
        setErrorMsg(saveRes.message || 'No se pudo actualizar animation_url.');
        return;
      }
      const savedUrl = String(saveRes.exercise?.animation_url || cleanUrl || '').trim();
      setExercises((prev) =>
        prev.map((row) =>
          String(row.id) === String(ex.id) ? { ...row, animation_url: savedUrl } : row
        )
      );
      setEditingExerciseUrlId('');
      setExerciseUrlDraft('');
      setFeedback(
        savedUrl
          ? `✓ Video guardado para "${ex.name}"`
          : `✓ Video quitado de "${ex.name}"`
      );
    } finally {
      setUploadingExerciseId('');
    }
  };

  const handleUploadExerciseAnimationFile = async (ex, file) => {
    if (!ex?.id || !file) return;
    setUploadingExerciseId(String(ex.id));
    setErrorMsg('');
    setFeedback('');
    try {
      const upRes = await uploadExerciseAnimationToStorage(file, ex.id);
      if (!upRes.ok || !upRes.publicUrl) {
        setErrorMsg(upRes.errorMessage || 'Error subiendo video al bucket exercise-animations.');
        return;
      }
      const saveRes = await upsertGymExerciseInCloud({
        ...ex,
        animation_url: upRes.publicUrl,
      });
      if (!saveRes.ok) {
        setErrorMsg(saveRes.message || 'Archivo subido pero falló guardar en gym_exercises.');
        return;
      }
      setExercises((prev) =>
        prev.map((row) =>
          String(row.id) === String(ex.id)
            ? { ...row, animation_url: upRes.publicUrl }
            : row
        )
      );
      setEditingExerciseUrlId('');
      setFeedback(`✓ Video MP4/GIF subido y guardado en "${ex.name}"`);
    } finally {
      setUploadingExerciseId('');
    }
  };

  const cloneMemberCandidates = useMemo(() => {
    const q = String(routineCloneMemberQuery || '').trim().toLowerCase();
    if (!q) return members.slice(0, 15);
    return members
      .filter((m) =>
        `${m.id || ''} ${m.nombre || m.name || ''} ${m.telefono || m.phone || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 15);
  }, [members, routineCloneMemberQuery]);

  const openRoutineInspector = (r) => {
    const cloned = {
      ...r,
      days: Array.isArray(r.days)
        ? r.days.map((d) => ({
            ...d,
            exercises: Array.isArray(d.exercises) ? d.exercises.map((ex) => ({ ...ex })) : [],
          }))
        : [],
    };
    const currentCoachName = String(r.coach_name || '').trim().toLowerCase();
    const matchesKnownCoach = coaches.some(
      (c) => String(c.name || '').trim().toLowerCase() === currentCoachName
    );
    setSelectedRoutine(r);
    setRoutineDraft(cloned);
    setRoutineCoachManualMode(Boolean(currentCoachName) && !matchesKnownCoach);
    setRoutineActiveDayIdx(0);
    setRoutineCloneTargetId('');
    setRoutineCloneMemberQuery('');
    setRoutineExerciseSearch('');
    setConfirmDeleteRoutine(false);
  };

  const handleSaveEditedRoutineModal = async () => {
    if (!routineDraft || isSavingRoutineModal) return;
    setIsSavingRoutineModal(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const nextCoachName = String(routineDraft.coach_name || '').trim();
      const res = await upsertMemberRoutineInCloud(
        {
          ...routineDraft,
          ...(nextCoachName ? { coach_name: nextCoachName, assigned_by_name: nextCoachName } : {}),
        },
        routineDraft.gym_id || 'default'
      );
      if (!res.ok) {
        setErrorMsg(res.message || 'No se pudo actualizar la rutina.');
        return;
      }
      setFeedback(res.message || 'Rutina actualizada en la nube ✓');
      setSelectedRoutine(null);
      setRoutineDraft(null);
      await loadDashboard();
    } finally {
      setIsSavingRoutineModal(false);
    }
  };

  const handleDeleteRoutine = async () => {
    if (!routineDraft?.id || isDeletingRoutine) return;
    setIsDeletingRoutine(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const res = await deleteMemberRoutineInCloud(routineDraft.id, routineDraft.gym_id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setRoutines((prev) => prev.filter((it) => String(it.id) !== String(routineDraft.id)));
      setFeedback(res.message);
      setConfirmDeleteRoutine(false);
      setSelectedRoutine(null);
      setRoutineDraft(null);
      await loadDashboard();
    } finally {
      setIsDeletingRoutine(false);
    }
  };

  const handleDeleteCoach = async (coachEntry) => {
    if (!coachEntry?.id || isDeletingCoachId) return;
    setIsDeletingCoachId(coachEntry.id);
    setFeedback('');
    setErrorMsg('');
    try {
      const res = await deleteGymCoachInCloud(coachEntry.id, coachEntry.gym_id);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setCoaches((prev) => prev.filter((c) => String(c.id) !== String(coachEntry.id)));
      setConfirmDeleteCoachId('');
      setFeedback(`Coach "${coachEntry.name}" eliminado de Supabase ✓`);
      await loadDashboard();
    } finally {
      setIsDeletingCoachId('');
    }
  };

  const handleCloneRoutineToMember = async (targetMemberId, targetSlotRoutineId = null) => {
    if (!routineDraft || !targetMemberId || isSavingRoutineModal) return;
    const targetMember = members.find((m) => String(m.id) === String(targetMemberId));
    if (!targetMember) {
      setErrorMsg('Selecciona un socio válido para clonar la rutina.');
      return;
    }
    setIsSavingRoutineModal(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const payload = {
        ...routineDraft,
        id: targetSlotRoutineId || ensureValidUuid(),
        gym_id: targetMember.gym_id || routineDraft.gym_id || 'default',
        member_id: targetMember.id,
        member_name: targetMember.nombre || targetMember.name || targetMember.id,
        is_general: false,
        title: `${routineDraft.title || 'Rutina Black Horse'}${targetSlotRoutineId ? '' : ' (Clonada)'}`,
        assigned_by_role: 'admin',
        assigned_by_name: authorizedMember?.nombre || 'Super Admin',
        updated_at: new Date().toISOString(),
      };
      const res = await upsertMemberRoutineInCloud(payload, payload.gym_id);
      if (!res.ok) {
        setErrorMsg(res.message || 'Error clonando rutina.');
        return;
      }
      setFeedback(`✅ Rutina asignada a ${payload.member_name} (${payload.member_id}).`);
      setSelectedRoutine(null);
      setRoutineDraft(null);
      await loadDashboard();
    } finally {
      setIsSavingRoutineModal(false);
    }
  };

  const filteredRoutines = useMemo(() => {
    const q = String(routineSearch || '').trim().toLowerCase();
    return routines.filter((r) => {
      if (routineGymFilter !== 'all' && String(r.gym_id || 'default') !== routineGymFilter) {
        return false;
      }
      if (!q) return true;
      return `${r.title || ''} ${r.member_name || ''} ${r.coach_name || ''} ${r.methodology || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [routines, routineGymFilter, routineSearch]);

  const openUserDetailModal = (u) => {
    setSelectedUserDetail(u);
    setVipDetailFeedback('');
    setVipMaxRoutinesDraft(Math.max(1, Math.min(4, Number(u?.maxRoutines) || 1)));
    setVipSkinsDraft(Array.isArray(u?.unlockedSkins) ? u.unlockedSkins : []);
    setVipActiveSkinDraft(String(u?.activeSkin || ''));
    setVipExcludeRankingDraft(Boolean(u?.excludeFromRanking));
  };

  const openPhotoLightbox = (url, name = '') => {
    if (!url) return;
    setPhotoZoomUrl(url);
    setPhotoZoomName(name);
    setPhotoZoomScale(1);
  };

  const handleSaveGymForm = async (e) => {
    e.preventDefault();
    setFeedback('');
    setErrorMsg('');
    const slug = (gymSlugDraft || slugifyGymName(gymNameDraft)).toLowerCase().trim();
    const id = gymIdDraft.trim() || slug;
    const res = await provisionNewGymSaasInCloud({
      id,
      gym_id: id,
      slug,
      name: gymNameDraft.trim() || 'Nueva Sucursal',
      city: gymCityDraft.trim(),
      state: gymStateDraft.trim(),
      owner_name: gymOwnerDraft.trim(),
      owner_phone: gymPhoneDraft.trim(),
      plan: gymPlanDraft,
      status: gymStatusDraft,
      expires_at: gymExpiryDraft || null,
    });
    if (!res.ok) {
      setErrorMsg(res.message || 'No se pudo dar de alta la sucursal.');
      return;
    }
    setFeedback(res.message);
    setShowGymForm(false);
    await loadDashboard();
  };

  const handleSaveSeason = async (e) => {
    e.preventDefault();
    setFeedback('');
    setErrorMsg('');
    const res = await upsertSeasonRouletteSuperAdminInCloud({
      id: seasonIdDraft || undefined,
      gym_id: seasonGymDraft || 'default',
      season_label: seasonLabelDraft,
      title: seasonTitleDraft,
      prize_name: seasonPrizeDraft,
      prize_description: seasonDescDraft,
      prize_image_url: seasonImgDraft,
      scheduled_at: seasonDateDraft
        ? new Date(seasonDateDraft).toISOString()
        : new Date().toISOString(),
      min_streak_days: seasonMinStreakDraft,
      status: seasonStatusDraft,
    });
    if (!res.ok) {
      setErrorMsg(res.message || 'Error guardando temporada.');
      return;
    }
    setFeedback(res.message);
    setSeasonIdDraft('');
    await loadDashboard();
  };

  const handleSaveVipPrivileges = async () => {
    if (!selectedUserDetail || selectedUserDetail.targetType !== 'member' || isSavingVipPrivileges) {
      return;
    }
    setIsSavingVipPrivileges(true);
    setFeedback('');
    setErrorMsg('');
    setVipDetailFeedback('');
    const finalSkins = vipActiveSkinDraft
      ? Array.from(new Set([...vipSkinsDraft, vipActiveSkinDraft]))
      : vipSkinsDraft;
    try {
      const res = await updateMemberPrivilegesInCloud({
        memberId: selectedUserDetail.id,
        max_routines: vipMaxRoutinesDraft,
        unlocked_skins: finalSkins,
        active_skin: vipActiveSkinDraft || null,
        exclude_from_streak_ranking: vipExcludeRankingDraft,
      });
      if (!res.ok) {
        setErrorMsg(res.message || 'Error actualizando privilegios.');
        return;
      }
      setVipSkinsDraft(finalSkins);
      setSelectedUserDetail((prev) =>
        prev && prev.id === selectedUserDetail.id
          ? {
              ...prev,
              maxRoutines: vipMaxRoutinesDraft,
              unlockedSkins: finalSkins,
              activeSkin: vipActiveSkinDraft || '',
              excludeFromRanking: vipExcludeRankingDraft,
            }
          : prev
      );
      setMembers((prev) =>
        prev.map((m) =>
          String(m.id) === String(selectedUserDetail.id)
            ? {
                ...m,
                max_routines: vipMaxRoutinesDraft,
                unlocked_skins: finalSkins,
                active_skin: vipActiveSkinDraft || '',
                exclude_from_streak_ranking: vipExcludeRankingDraft,
              }
            : m
        )
      );
      setVipDetailFeedback('Privilegios VIP y skins guardados en Supabase ✓');
      setFeedback(`${selectedUserDetail.name}: ${res.message}`);
      await loadDashboard();
    } finally {
      setIsSavingVipPrivileges(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white flex items-center justify-center p-6 pt-[max(env(safe-area-inset-top),24px)]">
        <div className="text-center space-y-3">
          <BlackHorseLogo variant="horizontal" lightText size="lg" />
          <p className="text-xs text-zinc-400">Verificando autorización Super Admin...</p>
        </div>
      </div>
    );
  }

  if (!authorizedEmail) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white flex flex-col justify-center p-4 sm:p-6 pt-[max(env(safe-area-inset-top),24px)]">
        <div className="w-full max-w-md mx-auto rounded-3xl border border-zinc-800 bg-[#141417] p-6 space-y-5 shadow-2xl">
          <div className="flex flex-col items-center gap-2 text-center">
            <BlackHorseLogo variant="horizontal" lightText size="md" />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#DC2626]/50 bg-[#DC2626]/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-red-200 mt-1">
              <Lock className="h-3.5 w-3.5 text-[#DC2626]" /> Super Admin Privado
            </div>
            <p className="text-xs text-zinc-400">
              Inicia sesión con tu cuenta autorizada (<span className="font-mono">platform_role = super_admin</span>).
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-red-500/60 bg-red-950/60 px-3.5 py-2.5 text-xs font-bold text-red-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Correo electrónico</label>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-3 text-base text-white focus:border-[#DC2626] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">Contraseña</label>
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-3 text-base text-white focus:border-[#DC2626] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full rounded-xl bg-[#DC2626] py-3.5 text-sm font-black text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
            >
              {isLoggingIn ? 'Autenticando...' : 'Entrar a Super Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 pb-28">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-[#0A0A0B]/95 backdrop-blur-md pt-[max(env(safe-area-inset-top),12px)]">
        <div className="max-w-5xl mx-auto px-4 pb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BlackHorseLogo variant="compact" lightText size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wider text-[#DC2626] flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> Super Admin
              </div>
              <div className="text-[11px] text-zinc-400 truncate">
                {authorizedMember?.nombre || authorizedEmail}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadDashboard}
              disabled={isLoadingData}
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-200 hover:border-zinc-600 cursor-pointer"
              title="Recargar datos"
            >
              <RefreshCw className={`h-4 w-4 ${isLoadingData ? 'animate-spin text-[#DC2626]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-bold text-rose-400 hover:bg-zinc-800 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-4 space-y-4">
        {feedback && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs font-bold text-emerald-200">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl border border-red-500/60 bg-red-950/50 px-4 py-2.5 text-xs font-bold text-red-200">
            {errorMsg}
          </div>
        )}

        {/* KPIs Globales (solo en pestaña Gyms) */}
        {activeTab === 'gyms' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
              <div className="text-[10px] font-bold uppercase text-zinc-400">Sucursales</div>
              <div className="text-xl font-black text-white font-mono mt-0.5">{gyms.length}</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
              <div className="text-[10px] font-bold uppercase text-zinc-400">Socios Totales</div>
              <div className="text-xl font-black text-white font-mono mt-0.5">{members.length}</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
              <div className="text-[10px] font-bold uppercase text-zinc-400">Rutinas en Nube</div>
              <div className="text-xl font-black text-white font-mono mt-0.5">{routines.length}</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
              <div className="text-[10px] font-bold uppercase text-zinc-400">Tickets Abiertos</div>
              <div
                className={`text-xl font-black font-mono mt-0.5 ${
                  openTicketsCount > 0 ? 'text-[#DC2626]' : 'text-emerald-400'
                }`}
              >
                {openTicketsCount}
              </div>
            </div>
          </div>
        )}

        <div key={activeTab} className="animate-bh-tab">
        {/* TAB 1: GIMNASIOS (PROVISIONING + CONTROL SAAS) */}
        {activeTab === 'gyms' && (
          <section className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-emerald-500/30 bg-[#141417] p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-300">Gyms Activos</div>
                <div className="text-lg font-black text-white font-mono mt-0.5">
                  {gymSubscriptionStats.activeCount}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-500/30 bg-[#141417] p-3">
                <div className="text-[10px] font-bold uppercase text-amber-300">
                  Por vencer (&le;7d)
                </div>
                <div className="text-lg font-black text-amber-300 font-mono mt-0.5">
                  {gymSubscriptionStats.expiringSoonCount}
                </div>
              </div>
              <div className="rounded-2xl border border-rose-500/30 bg-[#141417] p-3">
                <div className="text-[10px] font-bold uppercase text-rose-300">
                  Suspendidos / Vencidos
                </div>
                <div className="text-lg font-black text-rose-300 font-mono mt-0.5">
                  {gymSubscriptionStats.blockedOrExpiredCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Gimnasios y Sucursales
              </h2>
              <button
                type="button"
                onClick={() => {
                  setGymIdDraft('');
                  setGymNameDraft('');
                  setGymSlugDraft('');
                  setGymOwnerDraft('');
                  setGymPhoneDraft('');
                  setShowGymForm((p) => !p);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-[#DC2626] px-3 py-2 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Dar de alta nuevo gimnasio
              </button>
            </div>

            {showGymForm && (
              <form
                onSubmit={handleSaveGymForm}
                className="rounded-2xl border border-[#DC2626]/50 bg-[#141417] p-4 space-y-3"
              >
                <div className="text-xs font-extrabold text-zinc-300">
                  En 1 clic crea sucursal en <span className="font-mono">gyms</span>, branding en{' '}
                  <span className="font-mono">gym_branding</span> y registra al dueño en{' '}
                  <span className="font-mono">gym_coaches</span>.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={gymNameDraft}
                    onChange={(e) => {
                      setGymNameDraft(e.target.value);
                      if (!gymIdDraft) setGymSlugDraft(slugifyGymName(e.target.value));
                    }}
                    placeholder="Nombre del gimnasio"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={gymSlugDraft}
                    onChange={(e) => setGymSlugDraft(e.target.value)}
                    placeholder="slug (ej. black-horse-norte)"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                  <input
                    type="text"
                    value={gymCityDraft}
                    onChange={(e) => setGymCityDraft(e.target.value)}
                    placeholder="Ciudad"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={gymStateDraft}
                    onChange={(e) => setGymStateDraft(e.target.value)}
                    placeholder="Estado"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={gymOwnerDraft}
                    onChange={(e) => setGymOwnerDraft(e.target.value)}
                    placeholder="Dueño / Administrador"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="tel"
                    value={gymPhoneDraft}
                    onChange={(e) => setGymPhoneDraft(e.target.value)}
                    placeholder="Teléfono WhatsApp dueño"
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                  <select
                    value={gymPlanDraft}
                    onChange={(e) => setGymPlanDraft(e.target.value)}
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="Pro Mensual">Pro Mensual</option>
                    <option value="Multi-Sucursal">Multi-Sucursal</option>
                    <option value="Trial 14 días">Trial 14 días</option>
                  </select>
                  <input
                    type="date"
                    value={gymExpiryDraft}
                    onChange={(e) => setGymExpiryDraft(e.target.value)}
                    className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGymForm(false)}
                    className="rounded-xl border border-zinc-700 px-3 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white cursor-pointer"
                  >
                    Provisionar Gimnasio SaaS
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {gyms.map((g) => {
                const gid = String(g.id || g.gym_id);
                const expISO = String(g.expires_at || g.vigenciaISO || '').slice(0, 10);
                const nowLocal = new Date();
                const localTodayMidnight = new Date(
                  nowLocal.getFullYear(),
                  nowLocal.getMonth(),
                  nowLocal.getDate()
                ).getTime();
                const daysUntilExp = (() => {
                  const m = expISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                  if (!m) return null;
                  const expLocalMidnight = new Date(
                    Number(m[1]),
                    Number(m[2]) - 1,
                    Number(m[3])
                  ).getTime();
                  return Math.round((expLocalMidnight - localTodayMidnight) / 86400000);
                })();
                const isSusp = g.status === 'suspended';
                const lightClass = isSusp || (daysUntilExp !== null && daysUntilExp < 0)
                  ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.75)]'
                  : daysUntilExp !== null && daysUntilExp <= 7
                  ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]'
                  : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]';
                const lightLabel = isSusp
                  ? 'SUSPENDIDO'
                  : daysUntilExp === null
                  ? 'Sin vencimiento'
                  : daysUntilExp < 0
                  ? `Vencido hace ${Math.abs(daysUntilExp)} ${Math.abs(daysUntilExp) === 1 ? 'día' : 'días'}`
                  : daysUntilExp === 0
                  ? 'Vence HOY'
                  : `Quedan ${daysUntilExp} ${daysUntilExp === 1 ? 'día' : 'días'}`;
                const gymCheckins = checkinsCountByGym.get(gid) || 0;
                const gymDamaged = damagedCountByGym.get(gid) || 0;
                const gymMembersCount = membersCountByGym.get(gid) || 0;

                return (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${lightClass}`} />
                          <span className="text-sm font-black text-white truncate">
                            {g.name || g.nombreGym}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                          slug: {g.slug} · {g.city || g.ciudad || 'MX'} · Vence:{' '}
                          {expISO || 'Sin fecha'} · <span className={daysUntilExp !== null && daysUntilExp < 0 ? 'text-rose-400 font-bold' : 'text-zinc-200 font-bold'}>{lightLabel}</span>
                        </div>
                        {(g.owner_name || g.owner_phone) && (
                          <div className="text-[11px] text-zinc-400 mt-0.5">
                            Dueño: <span className="text-zinc-200 font-semibold">{g.owner_name || 'Sin nombre'}</span>
                            {g.owner_phone ? ` · ${g.owner_phone}` : ''}
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          isSusp
                            ? 'bg-red-950 text-red-300 border border-red-500/40'
                            : g.status === 'trial'
                            ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                            : 'bg-zinc-900 text-white border border-zinc-700'
                        }`}
                      >
                        {g.status} · {g.plan}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 px-2">
                        <div className="text-[10px] text-zinc-400">Socios</div>
                        <div className="font-mono font-black text-white">{gymMembersCount}</div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 px-2">
                        <div className="text-[10px] text-zinc-400">Accesos Hoy</div>
                        <div className="font-mono font-black text-emerald-400">{gymCheckins}</div>
                      </div>
                      <div className="rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 px-2">
                        <div className="text-[10px] text-zinc-400">Máquinas Fallo</div>
                        <div
                          className={`font-mono font-black ${
                            gymDamaged > 0 ? 'text-amber-400' : 'text-zinc-300'
                          }`}
                        >
                          {gymDamaged}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          setFeedback('');
                          const m = expISO.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                          const expMs = m
                            ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
                            : NaN;
                          const base =
                            Number.isFinite(expMs) && expMs >= localTodayMidnight
                              ? new Date(expMs)
                              : new Date(localTodayMidnight);
                          base.setDate(base.getDate() + 30);
                          const pad = (v) => String(v).padStart(2, '0');
                          const nextISO = `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
                          const r = await updateGymStatusAndExpiryInCloud({
                            gymId: g.id,
                            vigenciaISO: nextISO,
                            status: 'active',
                          });
                          if (!r.ok) {
                            setErrorMsg(r.message);
                            return;
                          }
                          setFeedback(r.message);
                          await loadDashboard();
                        }}
                        className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-zinc-100 hover:border-[#DC2626] cursor-pointer"
                      >
                        +30 días (Renovar Mes)
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg('');
                          setFeedback('');
                          const nextStatus = isSusp ? 'active' : 'suspended';
                          const r = await updateGymStatusAndExpiryInCloud({
                            gymId: g.id,
                            status: nextStatus,
                          });
                          if (!r.ok) {
                            setErrorMsg(r.message);
                            return;
                          }
                          setFeedback(r.message);
                          await loadDashboard();
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                          isSusp
                            ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60'
                            : 'border-rose-500/50 bg-rose-950/40 text-rose-200 hover:bg-rose-900/50'
                        }`}
                      >
                        {isSusp ? 'Activar' : 'Suspender'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingGym(g);
                          setGymEditExpiry(expISO);
                          setGymEditPlan(g.plan || 'Pro Mensual');
                          setGymEditOwnerName(g.owner_name || '');
                          setGymEditOwnerPhone(g.owner_phone || '');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:border-white cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Editar
                      </button>

                      {onEnterGymAsOwner && (
                        <button
                          type="button"
                          onClick={() => onEnterGymAsOwner(g)}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1.5 text-[11px] font-black text-white hover:bg-red-700 cursor-pointer"
                        >
                          <ExternalLink className="h-3 w-3" /> Entrar como Dueño
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: USUARIOS Y NIPS (public.members y public.gym_coaches) */}
        {activeTab === 'users' && (() => {
          const combinedUsers = [
            ...(coaches || []).map((c) => {
              const digits = String(c.phone || '').replace(/\D/g, '');
              const pinStr = String(c.pin || '').trim();
              const roleLow = String(c.role_type || 'coach').trim().toLowerCase();
              const normalizedRole =
                roleLow === 'admin' ||
                roleLow === 'administrador' ||
                roleLow === 'super_admin' ||
                roleLow === 'owner' ||
                roleLow.includes('admin')
                  ? 'admin'
                  : roleLow === 'receptionist' || roleLow === 'recepcionista'
                  ? 'receptionist'
                  : 'coach';
              const hasPlainPin = /^\d{4}$/.test(pinStr);
              const hasAuthLink = Boolean(c.auth_user_id);
              const isInternalAdminPhone =
                normalizedRole === 'admin' &&
                (digits.length === 0 || digits.slice(-10) === '0000000000');
              return {
                targetType: 'gym_coach',
                roleType: normalizedRole,
                roleBadge:
                  normalizedRole === 'admin'
                    ? 'ADMIN'
                    : normalizedRole === 'receptionist'
                    ? 'Recepción'
                    : 'Coach',
                id: String(c.id),
                gym_id: String(c.gym_id || 'default'),
                name: String(c.name || 'Coach').trim(),
                phone: digits.length >= 10 ? digits.slice(-10) : digits,
                pin: hasPlainPin ? pinStr : '',
                hasAuthLink,
                missingPhone: !isInternalAdminPhone && digits.length < 10,
                missingPin: normalizedRole === 'admin' ? false : !hasPlainPin && !hasAuthLink,
                photoUrl: c.avatar_url || c.photo_url || '',
                streak: 0,
                status: c.active === false || c.is_active === false ? 'Inactivo' : 'Activo',
                expiryDate: '',
                unlockedSkins: [],
                activeSkin: '',
                maxRoutines: 1,
                plan:
                  c.specialty ||
                  (normalizedRole === 'admin'
                    ? 'Admin'
                    : normalizedRole === 'receptionist'
                    ? 'Recepción'
                    : 'Coach'),
              };
            }),
            ...(members || []).map((m) => {
              const rawDigits = String(m.raw_phone ?? m.phone ?? m.telefono ?? '').replace(/\D/g, '');
              const rawPinVal = String(m.raw_pin !== undefined ? m.raw_pin : m.pin || '').trim();
              return {
                targetType: 'member',
                roleBadge: 'Socio',
                id: String(m.id),
                gym_id: String(m.gym_id || 'default'),
                name: String(m.name || m.nombre || 'Socio').trim(),
                phone: rawDigits.length >= 10 ? rawDigits.slice(-10) : rawDigits,
                pin: /^\d{4}$/.test(rawPinVal) ? rawPinVal : '',
                missingPhone: rawDigits.length < 10,
                missingPin: !/^\d{4}$/.test(rawPinVal),
                photoUrl: m.avatar_url || m.photo_url || m.fotoUrl || '',
                streak: Number(m.streak ?? m.rachaActual ?? 0) || 0,
                status: m.estado || (m.status === 'inactive' ? 'Inactivo' : 'Activo'),
                expiryDate: String(m.fechaVencimiento || m.expiry_date || '').slice(0, 10),
                unlockedSkins: Array.isArray(m.unlocked_skins) ? m.unlocked_skins : [],
                activeSkin: String(m.active_skin || '').trim(),
                excludeFromRanking: Boolean(m.exclude_from_streak_ranking),
                maxRoutines: Math.max(1, Math.min(4, Number(m.max_routines) || 1)),
                plan: m.plan || m.tarifaHabitual || 'Membresía',
              };
            }),
          ].filter((u) => {
            if (usersGymFilter !== 'all') {
              const gMatch =
                u.gym_id === usersGymFilter ||
                (usersGymFilter === 'default' && u.gym_id === 'black-horse');
              if (!gMatch) return false;
            }
            if (usersRoleFilter === 'members' && u.targetType !== 'member') return false;
            if (usersRoleFilter === 'coaches' && u.targetType !== 'gym_coach') return false;
            const q = String(usersSearch || '').trim().toLowerCase();
            if (q) {
              const hay = `${u.id} ${u.name} ${u.phone} ${u.pin}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

          const missingCount = combinedUsers.filter((u) => u.missingPhone || u.missingPin).length;

          return (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-white">
                    Usuarios y NIPs (Socios y Staff)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Mostrando {combinedUsers.length} registro(s) ·{' '}
                    <span className={missingCount > 0 ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                      {missingCount} con alerta de teléfono o NIP faltante
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={usersGymFilter}
                  onChange={(e) => setUsersGymFilter(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-[#141417] px-3 py-2 text-xs text-white"
                >
                  <option value="all">Todos los gimnasios</option>
                  {gyms.map((g) => (
                    <option key={`usr-gym-${g.id}`} value={g.id}>
                      {g.name || g.nombreGym} ({g.id})
                    </option>
                  ))}
                </select>
                <select
                  value={usersRoleFilter}
                  onChange={(e) => setUsersRoleFilter(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-[#141417] px-3 py-2 text-xs text-white"
                >
                  <option value="all">Socios y Coaches</option>
                  <option value="members">Solo Socios</option>
                  <option value="coaches">Solo Coaches / Staff</option>
                </select>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={usersSearch}
                    onChange={(e) => setUsersSearch(e.target.value)}
                    placeholder="Buscar nombre, ID, teléfono o NIP..."
                    className="w-full rounded-xl border border-zinc-700 bg-[#141417] pl-8 pr-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {combinedUsers.slice(0, 120).map((u) => (
                  <div
                    key={`${u.targetType}-${u.id}`}
                    className={`rounded-2xl border p-3.5 space-y-3 ${
                      u.missingPhone || u.missingPin
                        ? 'border-amber-500/45 bg-[#141417]'
                        : 'border-zinc-800 bg-[#141417]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          u.photoUrl ? openPhotoLightbox(u.photoUrl, u.name) : openUserDetailModal(u)
                        }
                        className="relative shrink-0 group cursor-pointer"
                        title={u.photoUrl ? 'Ampliar foto' : 'Ver ficha'}
                      >
                        {u.photoUrl ? (
                          <>
                            <img
                              src={u.photoUrl}
                              alt={u.name}
                              className="h-12 w-12 rounded-full object-cover border border-zinc-700"
                            />
                            <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-200 shadow">
                              <ZoomIn className="h-2.5 w-2.5" />
                            </span>
                          </>
                        ) : (
                          <span className="h-12 w-12 rounded-full border border-zinc-700 bg-zinc-900 text-zinc-200 font-black text-base flex items-center justify-center">
                            {String(u.name || '?').slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openUserDetailModal(u)}
                        className="flex-1 min-w-0 text-left space-y-1 cursor-pointer group"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                              u.targetType === 'gym_coach' && u.roleType === 'admin'
                                ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                                : u.targetType === 'gym_coach' && u.roleType === 'receptionist'
                                ? 'border border-sky-400/40 bg-sky-500/20 text-sky-200'
                                : u.targetType === 'gym_coach'
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-zinc-800 text-zinc-200'
                            }`}
                          >
                            {u.targetType === 'gym_coach' && u.roleType === 'admin' && (
                              <Crown className="h-2.5 w-2.5 text-amber-300" />
                            )}
                            {u.roleBadge}
                          </span>
                          {(u.activeSkin || u.unlockedSkins?.length > 0) && (
                            <span className="rounded bg-amber-500/15 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              ✨ VIP
                            </span>
                          )}
                          <span className="text-sm font-black text-white break-words leading-snug group-hover:text-red-300 transition">
                            {u.name}
                          </span>
                        </div>

                        <div className="text-[11px] font-mono text-zinc-400 break-all">
                          {gymNameById.get(u.gym_id) || u.gym_id} · {u.id}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-0.5">
                          <span className="inline-flex items-center gap-1 font-mono text-zinc-200">
                            <Phone className="h-3 w-3 text-zinc-500" />
                            {u.phone || '—'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-zinc-200">
                            <KeyRound className="h-3 w-3 text-zinc-500" />
                            NIP:{' '}
                            {u.pin ||
                              (u.roleType === 'admin'
                                ? '•••• (Admin)'
                                : u.hasAuthLink
                                ? '•••• (Seguro)'
                                : '—')}
                          </span>
                          {u.missingPhone && (
                            <span className="rounded bg-amber-950/70 border border-amber-500/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              ⚠️ Sin teléfono
                            </span>
                          )}
                          {u.missingPin && (
                            <span className="rounded bg-rose-950/70 border border-rose-500/50 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                              ⚠️ Sin NIP
                            </span>
                          )}
                        </div>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => openUserDetailModal(u)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900/90 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:border-white cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-zinc-300" />
                        Ver ficha
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setFeedback('');
                          setConfirmDeleteCoachId('');
                          setEditingUserEntry(u);
                          setUserEditPhone(u.phone || '');
                          setUserEditPin(u.pin || '');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:border-[#DC2626] cursor-pointer"
                      >
                        <Pencil className="h-3 w-3 text-[#DC2626]" />
                        Editar Tel / NIP
                      </button>

                      {u.targetType === 'gym_coach' && u.roleType !== 'admin' && (
                        confirmDeleteCoachId === u.id ? (
                          <div className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/60 bg-rose-950/60 px-2 py-1">
                            <span className="text-[10px] font-bold text-rose-200 px-1">
                              ¿Eliminar?
                            </span>
                            <button
                              type="button"
                              disabled={isDeletingCoachId === u.id}
                              onClick={() => handleDeleteCoach(u)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-black text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                            >
                              {isDeletingCoachId === u.id ? '...' : 'Sí'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeletingCoachId === u.id}
                              onClick={() => setConfirmDeleteCoachId('')}
                              className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-300 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg('');
                              setFeedback('');
                              setConfirmDeleteCoachId(u.id);
                            }}
                            className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                            title="Eliminar coach de public.gym_coaches"
                          >
                            <Trash2 className="h-3 w-3" />
                            Eliminar
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()}

        {/* TAB 3: INSPECCIÓN DE RUTINAS Y GESTOR DE VIDEOS DE EJERCICIOS */}
        {activeTab === 'routines' && (
          <section className="space-y-4">
            <div className="grid grid-cols-2 rounded-2xl border border-zinc-800 bg-[#141417] p-1 gap-1">
              <button
                type="button"
                onClick={() => setRoutinesSubTab('routines')}
                className={`rounded-xl py-2 px-3 text-xs font-black transition cursor-pointer ${
                  routinesSubTab === 'routines'
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Rutinas de Socios ({filteredRoutines.length})
              </button>
              <button
                type="button"
                onClick={() => setRoutinesSubTab('videos')}
                className={`rounded-xl py-2 px-3 text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  routinesSubTab === 'videos'
                    ? 'bg-[#DC2626] text-white shadow-sm'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>Videos de Ejercicios ({exercisesWithVideoCount}/{exercises.length})</span>
              </button>
            </div>

            {routinesSubTab === 'videos' ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <Film className="h-4 w-4 text-[#DC2626]" /> Videos de Ejercicios
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                        {exercisesWithVideoCount} / {exercises.length} con video en Supabase (`exercise-animations`)
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isRefreshingExercises}
                      onClick={handleRefreshExercisesCatalog}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingExercises ? 'animate-spin text-[#DC2626]' : ''}`} />
                      <span>Recargar</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                    <div className="relative">
                      <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={exerciseVideoSearch}
                        onChange={(e) => setExerciseVideoSearch(e.target.value)}
                        placeholder="Buscar ejercicio o músculo..."
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-9 pr-3 py-2 text-sm text-white focus:border-[#DC2626] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                      {[
                        { id: 'all', label: 'Todos' },
                        { id: 'with_video', label: 'Con video' },
                        { id: 'no_video', label: 'Sin video' },
                      ].map((flt) => (
                        <button
                          key={flt.id}
                          type="button"
                          onClick={() => setExerciseVideoFilter(flt.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                            exerciseVideoFilter === flt.id
                              ? 'bg-[#DC2626] text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {flt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {filteredExercisesForVideos.length === 0 ? (
                    <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-6 text-center text-xs text-zinc-400">
                      No hay ejercicios que coincidan con el filtro actual.
                    </div>
                  ) : (
                    filteredExercisesForVideos.map((ex) => {
                      const animUrl = String(ex.animation_url || '').trim();
                      const isVideo = /\.(mp4|webm)(\?|#|$)/i.test(animUrl);
                      const isBusy = uploadingExerciseId === String(ex.id);
                      const isEditingUrl = editingExerciseUrlId === String(ex.id);

                      return (
                        <div
                          key={ex.id}
                          className="rounded-2xl border border-zinc-800 bg-[#141417] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {animUrl ? (
                                <div className="h-14 w-14 rounded-xl border border-emerald-500/40 bg-black overflow-hidden shrink-0">
                                  {isVideo ? (
                                    <video
                                      src={animUrl}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <img
                                      src={animUrl}
                                      alt={ex.name}
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="h-14 w-14 rounded-xl border border-zinc-800 bg-zinc-950 flex flex-col items-center justify-center text-center px-1 shrink-0">
                                  <span className="text-[9px] font-bold uppercase text-zinc-500 leading-tight">
                                    Sin video
                                  </span>
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="text-xs sm:text-sm font-black text-white leading-snug line-clamp-2">
                                  {ex.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 font-bold text-red-200">
                                    {ex.muscle_group || 'General'}
                                  </span>
                                  {ex.equipment_type && (
                                    <span className="rounded-full bg-zinc-900 border border-zinc-800 px-2 py-0.5 font-semibold text-zinc-400">
                                      {ex.equipment_type}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <label
                                className={`inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white text-zinc-950 hover:bg-zinc-200 px-2.5 py-2 text-[11px] font-black transition cursor-pointer ${
                                  isBusy ? 'opacity-50 pointer-events-none' : ''
                                }`}
                              >
                                <Upload className="h-3.5 w-3.5 shrink-0" />
                                <span>{isBusy ? 'Subiendo...' : 'Subir MP4/GIF'}</span>
                                <input
                                  type="file"
                                  accept="video/mp4,video/webm,image/gif,image/webp"
                                  disabled={isBusy}
                                  className="hidden"
                                  onChange={(e) => {
                                    const picked = e.target.files?.[0];
                                    e.target.value = '';
                                    if (picked) void handleUploadExerciseAnimationFile(ex, picked);
                                  }}
                                />
                              </label>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  if (isEditingUrl) {
                                    setEditingExerciseUrlId('');
                                    setExerciseUrlDraft('');
                                  } else {
                                    setEditingExerciseUrlId(String(ex.id));
                                    setExerciseUrlDraft(animUrl);
                                  }
                                }}
                                title="Pegar URL directa"
                                className="h-9 w-9 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
                              >
                                <Link2 className="h-3.5 w-3.5" />
                              </button>

                              {animUrl && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveExerciseAnimationUrl(ex, '')}
                                  title="Quitar video"
                                  className="h-9 w-9 rounded-xl border border-red-500/30 bg-red-950/40 hover:bg-red-900/50 text-red-300 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditingUrl && (
                            <div className="flex items-center gap-2 pt-1 border-t border-zinc-800">
                              <input
                                type="url"
                                value={exerciseUrlDraft}
                                onChange={(e) => setExerciseUrlDraft(e.target.value)}
                                placeholder="https://.../ejercicio.mp4"
                                className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:border-[#DC2626] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleSaveExerciseAnimationUrl(ex, exerciseUrlDraft)
                                }
                                className="rounded-xl bg-[#DC2626] px-3 py-1.5 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                              >
                                Guardar URL
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Inspeccionar, Editar y Clonar Rutinas (toca cualquier tarjeta)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={routineGymFilter}
                    onChange={(e) => setRoutineGymFilter(e.target.value)}
                    className="rounded-xl border border-zinc-700 bg-[#141417] px-3 py-2 text-sm text-white"
                  >
                    <option value="all">Todas las sucursales</option>
                    {gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name || g.nombreGym}
                      </option>
                    ))}
                  </select>
                  <div className="relative">
                    <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={routineSearch}
                      onChange={(e) => setRoutineSearch(e.target.value)}
                      placeholder="Buscar por socio, coach o título..."
                      className="w-full rounded-xl border border-zinc-700 bg-[#141417] pl-9 pr-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {filteredRoutines.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openRoutineInspector(r)}
                      className="w-full text-left rounded-2xl border border-zinc-800 bg-[#141417] hover:border-[#DC2626] p-4 space-y-2 transition cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-black text-white">{r.title}</div>
                          <div className="text-xs text-zinc-400">
                            {r.is_general ? 'Rutina General' : `Socio: ${r.member_name || r.member_id}`} · Coach:{' '}
                            {r.coach_name} · {r.days_per_week} días
                          </div>
                        </div>
                        <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] font-mono text-zinc-300">
                          {gymNameById.get(r.gym_id) || r.gym_id}
                        </span>
                      </div>
                      {Array.isArray(r.days) && r.days.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {r.days.map((d, dIdx) => (
                            <span
                              key={dIdx}
                              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-zinc-300"
                            >
                              {d.label}: {d.exercises?.length || 0} ej.
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 4: SOPORTE, MÁQUINAS DAÑADAS Y CATÁLOGO gym_exercises */}
        {activeTab === 'support' && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                    <LifeBuoy className="h-4 w-4 text-[#DC2626]" /> Notificaciones y Soporte
                  </h2>
                  {openTicketsCount > 0 && (
                    <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-black text-white">
                      {openTicketsCount} {openTicketsCount === 1 ? 'nuevo' : 'nuevos'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {['Todos', 'Abierto', 'En proceso', 'Atendido', 'Resuelto'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTicketStatusFilter(st)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        ticketStatusFilter === st
                          ? 'bg-[#DC2626] text-white'
                          : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetchSupportTicketsFromCloud();
                      if (res?.ok) setTickets(res.tickets || []);
                    }}
                    aria-label="Actualizar tickets"
                    className="h-7 w-7 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {tickets
                  .filter((t) => ticketStatusFilter === 'Todos' || t.status === ticketStatusFilter)
                  .map((t) => {
                    const stVal = ticketStatusDrafts[t.id] || t.status || 'Abierto';
                    const isSolved = stVal === 'Atendido' || stVal === 'Resuelto';
                    const replyVal = ticketReplyDrafts[t.id] ?? t.admin_reply ?? '';
                    const rawDesc = String(t.description || t.message || '').trim();
                    const metaMatch = rawDesc.match(/^\[([^\]]+)\]\s*\n?([\s\S]*)$/);
                    const metaStr = metaMatch ? metaMatch[1] : '';
                    const bodyDesc = metaMatch ? metaMatch[2].trim() : rawDesc;
                    const metaPairs = metaStr ? metaStr.split('|').map((s) => s.trim()).filter(Boolean) : [];
                    const mxCreated = t.created_at
                      ? new Intl.DateTimeFormat('es-MX', {
                          timeZone: 'America/Mexico_City',
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        }).format(new Date(t.created_at))
                      : '';
                    return (
                      <div
                        key={t.id}
                        className={`rounded-xl border p-3.5 space-y-2.5 ${
                          isSolved
                            ? 'border-zinc-800 bg-zinc-950/70'
                            : 'border-[#DC2626]/40 bg-[#170f11]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                isSolved
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-[#DC2626] text-white'
                              }`}
                            >
                              {stVal === 'Abierto' ? 'Nuevo' : stVal}
                            </span>
                            <div className="text-xs font-black text-white truncate">{t.title}</div>
                          </div>
                          <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-mono text-zinc-300 shrink-0">
                            {t.gym_name || t.gym_id}
                            {mxCreated ? ` · ${mxCreated}` : ''}
                          </span>
                        </div>

                        {metaPairs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {metaPairs.map((item, mIdx) => (
                              <span
                                key={`${t.id}-m-${mIdx}`}
                                className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-[10px] font-semibold text-zinc-300"
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        )}

                        {bodyDesc && (
                          <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed whitespace-pre-wrap">
                            {bodyDesc}
                          </p>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <select
                            value={stVal}
                            onChange={(e) =>
                              setTicketStatusDrafts((p) => ({ ...p, [t.id]: e.target.value }))
                            }
                            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="Abierto">Abierto</option>
                            <option value="En proceso">En proceso</option>
                            <option value="Atendido">Atendido</option>
                            <option value="Resuelto">Resuelto</option>
                          </select>
                          <input
                            type="text"
                            value={replyVal}
                            onChange={(e) =>
                              setTicketReplyDrafts((p) => ({ ...p, [t.id]: e.target.value }))
                            }
                            placeholder="Nota o respuesta técnica..."
                            className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                          />
                          {!isSolved && (
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await updateSupportTicketReplyInCloud({
                                  ticketId: t.id,
                                  status: 'Atendido',
                                  adminReply: replyVal,
                                });
                                setFeedback(r.message);
                                if (r.ok) {
                                  setTicketStatusDrafts((p) => ({ ...p, [t.id]: 'Atendido' }));
                                  const fresh = await fetchSupportTicketsFromCloud();
                                  if (fresh?.ok) setTickets(fresh.tickets || []);
                                }
                              }}
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-200 hover:bg-emerald-500/25 cursor-pointer shrink-0"
                            >
                              ✓ Atendido
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await updateSupportTicketReplyInCloud({
                                ticketId: t.id,
                                status: stVal,
                                adminReply: replyVal,
                              });
                              setFeedback(r.message);
                              if (r.ok) await loadDashboard();
                            }}
                            className="rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-black text-white cursor-pointer shrink-0"
                          >
                            Guardar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                {tickets.length === 0 && (
                  <p className="text-xs text-zinc-500 py-3 text-center">
                    Sin reportes de soporte por ahora.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* TAB: MURO (PATROCINADOS + MODERACIÓN DE ANÓNIMOS) */}
        {activeTab === 'wall' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-2xl border border-zinc-800 bg-[#141417] p-1">
                <button
                  type="button"
                  onClick={() => setWallSubTab('sponsored')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black cursor-pointer transition ${
                    wallSubTab === 'sponsored'
                      ? 'bg-[#DC2626] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Patrocinados ({sponsoredPosts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setWallSubTab('moderation')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black cursor-pointer transition ${
                    wallSubTab === 'moderation'
                      ? 'bg-[#DC2626] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Moderación ({moderationPosts.length + moderationComments.length})
                </button>
              </div>
              <button
                type="button"
                disabled={isLoadingWallAdmin}
                onClick={loadWallAdminData}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#141417] px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingWallAdmin ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            </div>

            {wallSubTab === 'sponsored' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleSaveSponsoredPost}
                  className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-white">
                      {sponsoredIdDraft ? 'Editar anuncio patrocinado' : 'Nuevo anuncio global'}
                    </h3>
                    {sponsoredIdDraft && (
                      <button
                        type="button"
                        onClick={resetSponsoredForm}
                        className="text-[11px] font-bold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancelar edición
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Negocio / Patrocinador
                      </label>
                      <input
                        type="text"
                        required
                        value={sponsoredSponsorDraft}
                        onChange={(e) => setSponsoredSponsorDraft(e.target.value)}
                        placeholder="Ej. Suplementos Oaxaca"
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Título del anuncio
                      </label>
                      <input
                        type="text"
                        required
                        value={sponsoredTitleDraft}
                        onChange={(e) => setSponsoredTitleDraft(e.target.value)}
                        placeholder="Ej. 15% OFF en Proteína ISO"
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Texto promocional
                    </label>
                    <textarea
                      rows={2}
                      value={sponsoredDescDraft}
                      onChange={(e) => setSponsoredDescDraft(e.target.value)}
                      placeholder="Detalle de la promoción o beneficio para socios..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Imagen (URL o subir archivo)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={sponsoredImageDraft}
                          onChange={(e) => setSponsoredImageDraft(e.target.value)}
                          placeholder="https://..."
                          className="flex-1 min-w-0 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                        />
                        <label className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{isUploadingSponsoredImg ? 'Subiendo...' : 'Subir'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploadingSponsoredImg}
                            onChange={handleUploadSponsoredImage}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Botón CTA
                        </label>
                        <input
                          type="text"
                          value={sponsoredCtaLabelDraft}
                          onChange={(e) => setSponsoredCtaLabelDraft(e.target.value)}
                          placeholder="Ver promoción"
                          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          URL WhatsApp / Web
                        </label>
                        <input
                          type="url"
                          value={sponsoredCtaUrlDraft}
                          onChange={(e) => setSponsoredCtaUrlDraft(e.target.value)}
                          placeholder="https://wa.me/..."
                          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Vigente desde
                      </label>
                      <input
                        type="date"
                        value={String(sponsoredStartsAtDraft || '').slice(0, 10)}
                        onChange={(e) => setSponsoredStartsAtDraft(e.target.value)}
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Vigente hasta
                      </label>
                      <input
                        type="date"
                        value={String(sponsoredEndsAtDraft || '').slice(0, 10)}
                        onChange={(e) => setSponsoredEndsAtDraft(e.target.value)}
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="w-full flex items-center justify-between gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
                        <span>Anuncio activo</span>
                        <input
                          type="checkbox"
                          checked={sponsoredActiveDraft}
                          onChange={(e) => setSponsoredActiveDraft(e.target.checked)}
                          className="h-4 w-4 accent-[#DC2626]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Alcance de sucursales
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sponsoredAllGymsDraft}
                          onChange={(e) => setSponsoredAllGymsDraft(e.target.checked)}
                          className="h-4 w-4 accent-[#DC2626]"
                        />
                        <span>Todos los gyms</span>
                      </label>
                    </div>
                    {!sponsoredAllGymsDraft && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {gyms.map((g) => {
                          const gid = String(g.id);
                          const selected = sponsoredTargetGymsDraft.includes(gid);
                          return (
                            <button
                              key={`sp-target-${gid}`}
                              type="button"
                              onClick={() =>
                                setSponsoredTargetGymsDraft((prev) =>
                                  prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid]
                                )
                              }
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                selected
                                  ? 'border-[#DC2626] bg-[#DC2626]/20 text-white'
                                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                              }`}
                            >
                              {g.name || g.nombreGym || gid}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingSponsored || isUploadingSponsoredImg}
                    className="w-full rounded-xl bg-[#DC2626] hover:bg-red-600 disabled:opacity-50 py-2.5 text-xs font-black text-white cursor-pointer"
                  >
                    {isSavingSponsored
                      ? 'Guardando...'
                      : sponsoredIdDraft
                      ? 'Actualizar anuncio'
                      : 'Publicar anuncio patrocinado'}
                  </button>
                </form>

                <div className="space-y-2.5">
                  {sponsoredPosts.map((ad) => {
                    const scopeLabel =
                      Array.isArray(ad.target_gym_ids) && ad.target_gym_ids.length > 0
                        ? ad.target_gym_ids
                            .map((id) => gymNameById.get(id) || id)
                            .join(', ')
                        : 'Todos los gyms';
                    return (
                      <div
                        key={ad.id}
                        className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {ad.image_url && (
                              <img
                                src={ad.image_url}
                                alt={ad.title}
                                className="h-14 w-14 rounded-xl object-cover border border-zinc-700 shrink-0"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                    ad.active
                                      ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                      : 'bg-zinc-800 border border-zinc-700 text-zinc-400'
                                  }`}
                                >
                                  {ad.active ? 'Activo' : 'Pausado'}
                                </span>
                                <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                                  Clics: {ad.clicks_count || 0}
                                </span>
                                <span className="text-[10px] font-bold text-zinc-400 truncate">
                                  {scopeLabel}
                                </span>
                              </div>
                              <div className="text-xs font-bold text-zinc-400">
                                {ad.sponsor_name}
                              </div>
                              <div className="text-sm font-black text-white">{ad.title}</div>
                              {ad.description && (
                                <p className="text-xs text-zinc-300 line-clamp-2">{ad.description}</p>
                              )}
                              {(ad.starts_at || ad.ends_at) && (
                                <div className="text-[10px] font-mono text-zinc-500">
                                  Vigencia: {ad.starts_at ? String(ad.starts_at).slice(0, 10) : '∞'} →{' '}
                                  {ad.ends_at ? String(ad.ends_at).slice(0, 10) : '∞'}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-800/80">
                          <button
                            type="button"
                            onClick={() => {
                              setSponsoredIdDraft(ad.id);
                              setSponsoredSponsorDraft(ad.sponsor_name || '');
                              setSponsoredTitleDraft(ad.title || '');
                              setSponsoredDescDraft(ad.description || '');
                              setSponsoredImageDraft(ad.image_url || '');
                              setSponsoredCtaLabelDraft(ad.cta_label || '');
                              setSponsoredCtaUrlDraft(ad.cta_url || '');
                              const hasTargets =
                                Array.isArray(ad.target_gym_ids) && ad.target_gym_ids.length > 0;
                              setSponsoredAllGymsDraft(!hasTargets);
                              setSponsoredTargetGymsDraft(hasTargets ? ad.target_gym_ids : []);
                              setSponsoredStartsAtDraft(ad.starts_at ? String(ad.starts_at).slice(0, 10) : '');
                              setSponsoredEndsAtDraft(ad.ends_at ? String(ad.ends_at).slice(0, 10) : '');
                              setSponsoredActiveDraft(ad.active !== false);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSponsoredActive(ad)}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                          >
                            <span>{ad.active ? 'Pausar' : 'Activar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSponsoredPost(ad)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {sponsoredPosts.length === 0 && !isLoadingWallAdmin && (
                    <p className="rounded-2xl border border-zinc-800 bg-[#141417] p-6 text-center text-xs text-zinc-400">
                      Aún no hay anuncios patrocinados creados.
                    </p>
                  )}
                </div>
              </div>
            )}

            {wallSubTab === 'moderation' && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={moderationGymFilter}
                    onChange={(e) => setModerationGymFilter(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="all">Todos los gimnasios</option>
                    <option value="default">Sucursal Default</option>
                    {gyms.map((g) => (
                      <option key={`mod-gym-${g.id}`} value={g.id}>
                        {g.name || g.nombreGym || g.id}
                      </option>
                    ))}
                  </select>

                  <select
                    value={moderationKindFilter}
                    onChange={(e) => setModerationKindFilter(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="all">Todo (Posts y Comentarios)</option>
                    <option value="anonymous">Solo Anónimos 🥷 (ver identidad real)</option>
                    <option value="posts">Solo Publicaciones</option>
                    <option value="comments">Solo Comentarios</option>
                  </select>
                </div>

                {(() => {
                  const combined = [
                    ...(moderationKindFilter === 'comments'
                      ? []
                      : moderationPosts.map((p) => ({ ...p, _modKind: 'post' }))),
                    ...(moderationKindFilter === 'posts'
                      ? []
                      : moderationComments.map((c) => ({ ...c, _modKind: 'comment' }))),
                  ]
                    .filter((it) => moderationKindFilter !== 'anonymous' || it.is_anonymous)
                    .sort((a, b) =>
                      String(b.created_at || '').localeCompare(String(a.created_at || ''))
                    );

                  if (combined.length === 0) {
                    return (
                      <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-6 text-center text-xs text-zinc-400">
                        {isLoadingWallAdmin
                          ? 'Cargando actividad del Muro...'
                          : 'Sin publicaciones o comentarios para este filtro.'}
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2.5">
                      {combined.map((item) => {
                        const isComment = item._modKind === 'comment';
                        const gymLabel = gymNameById.get(item.gym_id) || item.gym_id || 'default';
                        return (
                          <div
                            key={`mod-${item._modKind}-${item.id}`}
                            className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${
                                    isComment
                                      ? 'border-sky-500/35 bg-sky-500/15 text-sky-200'
                                      : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                                  }`}
                                >
                                  {isComment ? 'Comentario' : 'Publicación'}
                                </span>
                                {item.is_anonymous ? (
                                  <span className="rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                                    🥷 Anónimo · Real: {item.real_author_name}
                                  </span>
                                ) : (
                                  <span className="text-xs font-black text-white">
                                    {item.real_author_name}
                                  </span>
                                )}
                                <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                                  {gymLabel}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteModerationItem(
                                    isComment ? 'comment' : 'post',
                                    item
                                  )
                                }
                                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 px-2.5 py-1 text-[11px] font-black text-red-200 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                            {item.content && (
                              <p className="text-xs text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
                                {item.content}
                              </p>
                            )}
                            {item.photo_url && (
                              <img
                                src={item.photo_url}
                                alt="Foto moderación"
                                className="max-h-40 rounded-xl border border-zinc-800 object-cover"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: TEMPORADAS / PREMIOS (streak_roulettes) */}
        {activeTab === 'seasons' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Temporadas y Premios
              </h2>
              {seasonIdDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSeasonIdDraft('');
                    setSeasonTitleDraft('Temporada Black Horse');
                    setSeasonPrizeDraft('Bote de Proteína + Mes Gratis');
                    setSeasonImgDraft('');
                    setSeasonStatusDraft('activa');
                  }}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] font-bold text-zinc-200 cursor-pointer"
                >
                  + Nueva temporada
                </button>
              )}
            </div>

            {/* Vista Previa en Vivo de la Temporada */}
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#19140E] via-[#141417] to-[#111114] p-4 flex items-center gap-3.5 shadow-lg">
              {seasonImgDraft ? (
                <img
                  src={seasonImgDraft}
                  alt={seasonPrizeDraft || 'Premio'}
                  className="h-16 w-16 rounded-2xl object-cover border border-amber-400/40 shrink-0 bg-black"
                />
              ) : (
                <div className="h-16 w-16 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
                  <Trophy className="h-7 w-7 text-amber-400" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase border ${
                      seasonStatusDraft === 'activa'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : seasonStatusDraft === 'programada'
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-600 bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {seasonStatusDraft === 'activa'
                      ? 'ACTIVA'
                      : seasonStatusDraft === 'programada'
                      ? 'PROGRAMADA'
                      : 'INACTIVA'}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-amber-300">
                    {seasonLabelDraft || 'T01'} ·{' '}
                    {seasonGymDraft === 'default'
                      ? 'Sucursal Default'
                      : gymNameById.get(seasonGymDraft) || seasonGymDraft}
                  </span>
                </div>
                <div className="text-sm font-black text-white break-words leading-snug">
                  {seasonTitleDraft || 'Temporada sin título'}
                </div>
                <div className="text-xs font-semibold text-amber-200 break-words">
                  🎁 Premio: {seasonPrizeDraft || 'Sin premio definido'}
                </div>
              </div>
            </div>

            <form
              onSubmit={handleSaveSeason}
              className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Sucursal
                  </label>
                  <select
                    value={seasonGymDraft}
                    onChange={(e) => setSeasonGymDraft(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="default">Sucursal Default</option>
                    {gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name || g.nombreGym}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Código (ej. T01)
                  </label>
                  <input
                    type="text"
                    value={seasonLabelDraft}
                    onChange={(e) => setSeasonLabelDraft(e.target.value)}
                    placeholder="Ej. T01"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Nombre de Temporada
                  </label>
                  <input
                    type="text"
                    required
                    value={seasonTitleDraft}
                    onChange={(e) => setSeasonTitleDraft(e.target.value)}
                    placeholder="Nombre de la temporada"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Premio
                  </label>
                  <input
                    type="text"
                    required
                    value={seasonPrizeDraft}
                    onChange={(e) => setSeasonPrizeDraft(e.target.value)}
                    placeholder="Ej. Bote de Proteína + Mes Gratis"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Fecha y hora de cierre
                  </label>
                  <input
                    type="datetime-local"
                    value={seasonDateDraft}
                    onChange={(e) => setSeasonDateDraft(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Estado
                  </label>
                  <select
                    value={seasonStatusDraft}
                    onChange={(e) => setSeasonStatusDraft(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="activa">Activa</option>
                    <option value="programada">Programada</option>
                    <option value="finalizada">Finalizada / Inactiva</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Foto del premio (URL o Subir foto)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={seasonImgDraft}
                    onChange={(e) => setSeasonImgDraft(e.target.value)}
                    placeholder="https://... o sube una imagen"
                    className="flex-1 min-w-[200px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
                    <Upload className="h-3.5 w-3.5 text-[#DC2626]" />
                    {isUploadingPrizeImg ? 'Subiendo...' : 'Subir foto'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setIsUploadingPrizeImg(true);
                        const up = await uploadAnnouncementImagesToStorage(
                          [f],
                          seasonGymDraft || 'default'
                        );
                        if (up?.ok && up.urls?.[0]) setSeasonImgDraft(up.urls[0]);
                        setIsUploadingPrizeImg(false);
                      }}
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="w-full sm:w-auto rounded-xl bg-[#DC2626] px-4 py-2.5 text-xs font-black text-white cursor-pointer"
              >
                {seasonIdDraft ? 'Actualizar Temporada' : 'Crear / Guardar Temporada'}
              </button>
            </form>

            <div className="space-y-2">
              {roulettes.map((roul) => (
                <div
                  key={roul.id}
                  className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {roul.prize_image_url ? (
                      <img
                        src={roul.prize_image_url}
                        alt={roul.prize_name || 'Premio'}
                        className="h-12 w-12 rounded-xl object-cover border border-zinc-700 shrink-0 bg-black"
                      />
                    ) : (
                      <span className="h-12 w-12 rounded-xl border border-zinc-800 bg-zinc-900 flex items-center justify-center shrink-0">
                        <Trophy className="h-5 w-5 text-amber-400" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white break-words">
                        {roul.season_label} · {roul.title || roul.prize_name} ({roul.status})
                      </div>
                      <div className="text-[11px] text-amber-300 truncate">
                        Premio: {roul.prize_name}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400">
                        {gymNameById.get(roul.gym_id) || roul.gym_id} · Cierre:{' '}
                        {String(roul.scheduled_at || '').slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSeasonIdDraft(roul.id);
                      setSeasonGymDraft(roul.gym_id || 'default');
                      setSeasonLabelDraft(roul.season_label || 'T01');
                      setSeasonTitleDraft(roul.title || '');
                      setSeasonPrizeDraft(roul.prize_name || '');
                      setSeasonDescDraft(roul.prize_description || '');
                      setSeasonImgDraft(roul.prize_image_url || '');
                      setSeasonMinStreakDraft(Number(roul.min_streak_days) || 5);
                      setSeasonStatusDraft(roul.status || 'activa');
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white cursor-pointer shrink-0"
                  >
                    Editar
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        </div>
      </main>

      {/* Modal Inspector / Editor / Clonador de Rutina */}
      {selectedRoutine && routineDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            setSelectedRoutine(null);
            setRoutineDraft(null);
          }}
        >
          <div
            className="w-full max-w-2xl rounded-3xl border border-zinc-800 bg-[#141417] text-white shadow-2xl overflow-hidden max-h-[85dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-wider text-[#DC2626]">
                  Inspección y Clonación · {gymNameById.get(routineDraft.gym_id) || routineDraft.gym_id}
                </div>
                <h3 className="text-sm font-black text-white truncate">{routineDraft.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRoutine(null);
                  setRoutineDraft(null);
                }}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer"
                aria-label="Cerrar inspector de rutina"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                    Título de rutina
                  </label>
                  <input
                    type="text"
                    value={routineDraft.title || ''}
                    onChange={(e) => setRoutineDraft((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Título de rutina"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                    Coach asignado (gym_coaches)
                  </label>
                  <div className="space-y-1.5">
                    <select
                      value={
                        routineCoachManualMode
                          ? '__manual__'
                          : coaches.find(
                              (c) =>
                                String(c.name || '').trim().toLowerCase() ===
                                String(routineDraft.coach_name || '').trim().toLowerCase()
                            )?.id || '__manual__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__manual__') {
                          setRoutineCoachManualMode(true);
                          return;
                        }
                        setRoutineCoachManualMode(false);
                        const chosen = coaches.find((c) => String(c.id) === String(val));
                        if (chosen) {
                          setRoutineDraft((p) => ({
                            ...p,
                            coach_name: chosen.name,
                            assigned_by_name: chosen.name,
                          }));
                        }
                      }}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      {coaches
                        .slice()
                        .sort((a, b) => {
                          const aSame = String(a.gym_id) === String(routineDraft.gym_id) ? 0 : 1;
                          const bSame = String(b.gym_id) === String(routineDraft.gym_id) ? 0 : 1;
                          return aSame - bSame;
                        })
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · {gymNameById.get(c.gym_id) || c.gym_id}
                          </option>
                        ))}
                      <option value="__manual__">Personalizado / Escribir manual...</option>
                    </select>
                    {(routineCoachManualMode ||
                      !coaches.some(
                        (c) =>
                          String(c.name || '').trim().toLowerCase() ===
                          String(routineDraft.coach_name || '').trim().toLowerCase()
                      )) && (
                      <input
                        type="text"
                        value={routineDraft.coach_name || ''}
                        onChange={(e) =>
                          setRoutineDraft((p) => ({
                            ...p,
                            coach_name: e.target.value,
                            assigned_by_name: e.target.value,
                          }))
                        }
                        placeholder="Nombre manual del coach"
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Días de la rutina */}
              {Array.isArray(routineDraft.days) && routineDraft.days.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {routineDraft.days.map((d, dIdx) => (
                      <button
                        key={dIdx}
                        type="button"
                        onClick={() => setRoutineActiveDayIdx(dIdx)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                          routineActiveDayIdx === dIdx
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                        }`}
                      >
                        {d.label} ({d.exercises?.length || 0})
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const activeDay = routineDraft.days[routineActiveDayIdx];
                    if (!activeDay) return null;
                    return (
                      <div className="space-y-2">
                        {(activeDay.exercises || []).map((ex, eIdx) => (
                          <div
                            key={`${ex.uid || ex.name}-${eIdx}`}
                            className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">
                                {eIdx + 1}. {ex.name} ({ex.muscle_group || 'General'})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === routineActiveDayIdx
                                        ? { ...d, exercises: d.exercises.filter((_, i) => i !== eIdx) }
                                        : d
                                    ),
                                  }))
                                }
                                className="text-zinc-400 hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                type="number"
                                min={1}
                                max={10}
                                value={ex.series || 4}
                                onChange={(e) =>
                                  setRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === routineActiveDayIdx
                                        ? {
                                            ...d,
                                            exercises: d.exercises.map((it, i) =>
                                              i === eIdx ? { ...it, series: Number(e.target.value) || 4 } : it
                                            ),
                                          }
                                        : d
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-mono text-white"
                                placeholder="Series"
                              />
                              <input
                                type="text"
                                value={ex.reps || '10–12 reps'}
                                onChange={(e) =>
                                  setRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === routineActiveDayIdx
                                        ? {
                                            ...d,
                                            exercises: d.exercises.map((it, i) =>
                                              i === eIdx ? { ...it, reps: e.target.value } : it
                                            ),
                                          }
                                        : d
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white"
                                placeholder="Reps"
                              />
                              <input
                                type="number"
                                min={15}
                                max={300}
                                value={ex.rest_seconds || 90}
                                onChange={(e) =>
                                  setRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === routineActiveDayIdx
                                        ? {
                                            ...d,
                                            exercises: d.exercises.map((it, i) =>
                                              i === eIdx
                                                ? { ...it, rest_seconds: Number(e.target.value) || 90 }
                                                : it
                                            ),
                                          }
                                        : d
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-mono text-white"
                                placeholder="Descanso (s)"
                              />
                            </div>
                          </div>
                        ))}

                        {/* Agregar ejercicio desde gym_exercises */}
                        <div className="space-y-1.5 pt-1">
                          <input
                            type="text"
                            value={routineExerciseSearch}
                            onChange={(e) => setRoutineExerciseSearch(e.target.value)}
                            placeholder="Agregar ejercicio de gym_exercises al día actual..."
                            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                          />
                          {routineExerciseSearch.trim() && (
                            <div className="max-h-32 overflow-y-auto space-y-1">
                              {exercises
                                .filter(
                                  (ex) =>
                                    ex.is_active !== false &&
                                    `${ex.name || ''} ${ex.muscle_group || ''}`
                                      .toLowerCase()
                                      .includes(routineExerciseSearch.trim().toLowerCase())
                                )
                                .slice(0, 10)
                                .map((ex) => (
                                  <button
                                    key={`add-ex-${ex.id}`}
                                    type="button"
                                    onClick={() => {
                                      setRoutineDraft((prev) => ({
                                        ...prev,
                                        days: prev.days.map((d, idx) =>
                                          idx === routineActiveDayIdx
                                            ? {
                                                ...d,
                                                exercises: [
                                                  ...(d.exercises || []),
                                                  {
                                                    uid: `SA-EX-${Date.now()}-${ex.id}`,
                                                    name: ex.name,
                                                    muscle_group: ex.muscle_group,
                                                    equipment_type: ex.equipment_type || 'Máquina',
                                                    series: 4,
                                                    reps: '10–12 reps',
                                                    rest_seconds: 90,
                                                  },
                                                ],
                                              }
                                            : d
                                        ),
                                      }));
                                      setRoutineExerciseSearch('');
                                    }}
                                    className="w-full text-left rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white hover:border-[#DC2626] flex justify-between cursor-pointer"
                                  >
                                    <span>+ {ex.name}</span>
                                    <span className="text-zinc-400">{ex.muscle_group}</span>
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              <button
                type="button"
                disabled={isSavingRoutineModal}
                onClick={handleSaveEditedRoutineModal}
                className="w-full rounded-xl bg-[#DC2626] py-2.5 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isSavingRoutineModal ? 'Guardando...' : 'Guardar Cambios en Rutina'}
              </button>

              {/* Clonar a otro socio / Slots VIP SOC-584 */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 space-y-2.5">
                <div className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Duplicar / Clonar Rutina a Otro Socio
                </div>
                <input
                  type="text"
                  value={routineCloneMemberQuery}
                  onChange={(e) => setRoutineCloneMemberQuery(e.target.value)}
                  placeholder="Buscar socio destino (ej. SOC-584, nombre)..."
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {cloneMemberCandidates.map((m) => (
                    <button
                      key={`clone-cand-${m.id}`}
                      type="button"
                      onClick={() => setRoutineCloneTargetId(m.id)}
                      className={`w-full text-left rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer ${
                        routineCloneTargetId === m.id
                          ? 'border-[#DC2626] bg-[#DC2626]/20 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {m.nombre || m.name} ({m.id}) · {gymNameById.get(m.gym_id) || m.gym_id}
                    </button>
                  ))}
                </div>
                {routineCloneTargetId && (
                  <button
                    type="button"
                    disabled={isSavingRoutineModal}
                    onClick={() => handleCloneRoutineToMember(routineCloneTargetId)}
                    className="w-full rounded-xl border border-[#DC2626] bg-[#DC2626]/15 py-2 text-xs font-black text-red-100 hover:bg-[#DC2626] hover:text-white cursor-pointer"
                  >
                    Clonar rutina al socio seleccionado
                  </button>
                )}
              </div>

              {/* Eliminar rutina de member_routines */}
              <div className="pt-2 border-t border-zinc-800">
                {confirmDeleteRoutine ? (
                  <div className="rounded-xl border border-rose-500/60 bg-rose-950/50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-200">
                      ¿Eliminar esta rutina permanentemente de Supabase?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isDeletingRoutine}
                        onClick={handleDeleteRoutine}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        {isDeletingRoutine ? 'Eliminando...' : 'Sí, eliminar'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingRoutine}
                        onClick={() => setConfirmDeleteRoutine(false)}
                        className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-300 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRoutine(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/30 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-900/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar rutina de la nube
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edición de Suscripción y Dueño (public.gyms) */}
      {editingGym && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isSavingGymEdit) setEditingGym(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (isSavingGymEdit) return;
              setIsSavingGymEdit(true);
              setErrorMsg('');
              setFeedback('');
              try {
                const res = await updateGymStatusAndExpiryInCloud({
                  gymId: editingGym.id,
                  vigenciaISO: gymEditExpiry || undefined,
                  plan: gymEditPlan,
                  ownerName: gymEditOwnerName,
                  ownerPhone: gymEditOwnerPhone,
                });
                if (!res.ok) {
                  setErrorMsg(res.message);
                  return;
                }
                setFeedback(res.message);
                setEditingGym(null);
                await loadDashboard();
              } finally {
                setIsSavingGymEdit(false);
              }
            }}
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#141417] p-5 pb-6 max-h-[85dvh] overflow-y-auto text-white shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">
                  Editar Suscripción · {editingGym.name || editingGym.nombreGym}
                </h3>
                <p className="text-[11px] font-mono text-zinc-400">ID: {editingGym.id}</p>
              </div>
              <button
                type="button"
                disabled={isSavingGymEdit}
                onClick={() => setEditingGym(null)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-bold text-zinc-300 mb-1">Fecha de vencimiento (expires_at)</label>
                <input
                  type="date"
                  value={gymEditExpiry}
                  onChange={(e) => setGymEditExpiry(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-300 mb-1">Plan SaaS</label>
                <select
                  value={gymEditPlan}
                  onChange={(e) => setGymEditPlan(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                >
                  <option value="Pro Mensual">Pro Mensual</option>
                  <option value="Multi-Sucursal">Multi-Sucursal</option>
                  <option value="Trial 14 días">Trial 14 días</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-zinc-300 mb-1">Nombre del Dueño</label>
                <input
                  type="text"
                  value={gymEditOwnerName}
                  onChange={(e) => setGymEditOwnerName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-300 mb-1">Teléfono del Dueño</label>
                <input
                  type="tel"
                  value={gymEditOwnerPhone}
                  onChange={(e) => setGymEditOwnerPhone(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSavingGymEdit}
                onClick={() => setEditingGym(null)}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingGymEdit}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
              >
                {isSavingGymEdit ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ficha Completa de Usuario (Foto clicable + Datos + Racha + Privilegios VIP) */}
      {selectedUserDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setSelectedUserDetail(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#141417] p-5 pb-6 max-h-[85dvh] overflow-y-auto text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                {selectedUserDetail.photoUrl ? (
                  <button
                    type="button"
                    onClick={() => openPhotoLightbox(selectedUserDetail.photoUrl, selectedUserDetail.name)}
                    className="relative shrink-0 cursor-pointer group"
                    title="Ver foto en pantalla completa"
                  >
                    <img
                      src={selectedUserDetail.photoUrl}
                      alt={selectedUserDetail.name}
                      className="h-16 w-16 rounded-2xl object-cover border border-zinc-700 group-hover:border-white transition"
                    />
                    <span className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-white shadow">
                      <ZoomIn className="h-3 w-3" />
                    </span>
                  </button>
                ) : (
                  <span className="h-16 w-16 rounded-2xl border border-zinc-700 bg-zinc-900 text-zinc-200 font-black text-2xl flex items-center justify-center shrink-0">
                    {String(selectedUserDetail.name || '?').slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 space-y-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                      selectedUserDetail.targetType === 'gym_coach' &&
                      selectedUserDetail.roleType === 'admin'
                        ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : selectedUserDetail.targetType === 'gym_coach' &&
                          selectedUserDetail.roleType === 'receptionist'
                        ? 'border border-sky-400/40 bg-sky-500/20 text-sky-200'
                        : selectedUserDetail.targetType === 'gym_coach'
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-zinc-800 text-zinc-200'
                    }`}
                  >
                    {selectedUserDetail.roleBadge}
                  </span>
                  <h3 className="text-base font-black text-white break-words leading-snug">
                    {selectedUserDetail.name}
                  </h3>
                  <p className="text-[11px] font-mono text-zinc-400 break-all">
                    {gymNameById.get(selectedUserDetail.gym_id) || selectedUserDetail.gym_id} · {selectedUserDetail.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
                aria-label="Cerrar ficha de usuario"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Teléfono</div>
                <div className="font-mono font-bold text-white mt-0.5">
                  {selectedUserDetail.phone || 'Sin registrar'}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-400">NIP Actual</div>
                <div className="font-mono font-bold text-white mt-0.5 tracking-widest">
                  {selectedUserDetail.pin ||
                    (selectedUserDetail.roleType === 'admin'
                      ? '•••• (Admin)'
                      : selectedUserDetail.hasAuthLink
                      ? '•••• (Seguro)'
                      : 'Sin NIP')}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Racha Actual</div>
                <div className="font-mono font-bold text-amber-300 mt-0.5">
                  {selectedUserDetail.targetType === 'member'
                    ? `${selectedUserDetail.streak} ${selectedUserDetail.streak === 1 ? 'día' : 'días'}`
                    : 'Staff'}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Membresía / Estatus</div>
                <div className="font-bold text-white mt-0.5">
                  {selectedUserDetail.status || 'Activo'}
                  {selectedUserDetail.expiryDate ? ` · ${selectedUserDetail.expiryDate}` : ''}
                </div>
              </div>
            </div>

            {selectedUserDetail.targetType === 'member' && (
              <div className="rounded-2xl border border-amber-500/30 bg-zinc-950/80 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Crown className="h-4 w-4 text-amber-400" /> Privilegios VIP &amp; Skins
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {selectedUserDetail.plan || 'Membresía'}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                    Límite de rutinas simultáneas (max_routines)
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setVipMaxRoutinesDraft(num)}
                        className={`rounded-xl border py-2 text-xs font-black cursor-pointer ${
                          vipMaxRoutinesDraft === num
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-zinc-300">
                    Skins desbloqueadas (unlocked_skins)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {AVAILABLE_SKINS.map((sk) => {
                      const hasSkin = vipSkinsDraft.includes(sk.id);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() =>
                            setVipSkinsDraft((prev) =>
                              prev.includes(sk.id)
                                ? prev.filter((x) => x !== sk.id)
                                : [...prev, sk.id]
                            )
                          }
                          className={`text-left rounded-xl border px-2.5 py-2 text-[11px] font-bold flex items-center justify-between gap-1 cursor-pointer ${
                            hasSkin
                              ? 'border-amber-400 bg-amber-950/30 text-amber-200'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          <span className="truncate">{sk.label}</span>
                          <span className="shrink-0">
                            {hasSkin ? <Check className="h-3.5 w-3.5 text-amber-400" /> : sk.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    Skin activa (active_skin)
                  </label>
                  <select
                    value={vipActiveSkinDraft}
                    onChange={(e) => {
                      const nextSkin = e.target.value;
                      setVipActiveSkinDraft(nextSkin);
                      if (nextSkin) {
                        setVipSkinsDraft((prev) =>
                          prev.includes(nextSkin) ? prev : [...prev, nextSkin]
                        );
                      }
                    }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Estándar Black Horse</option>
                    {AVAILABLE_SKINS.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2.5 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-zinc-200">
                      Excluir del ranking de rachas (Salón de la Fama)
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Ideal para coaches o staff: conserva su racha personal sin aparecer en Top 100.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={vipExcludeRankingDraft}
                    onClick={() => setVipExcludeRankingDraft((prev) => !prev)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      vipExcludeRankingDraft ? 'bg-[#DC2626]' : 'bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        vipExcludeRankingDraft ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </label>

                {vipDetailFeedback && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-[11px] font-bold text-emerald-200">
                    {vipDetailFeedback}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isSavingVipPrivileges}
                  onClick={handleSaveVipPrivileges}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 py-2.5 text-xs font-black hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isSavingVipPrivileges ? 'Guardando...' : 'Guardar privilegios VIP en Supabase'}
                </button>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="flex-1 rounded-xl border border-zinc-700 py-2.5 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedUserDetail;
                  setSelectedUserDetail(null);
                  setErrorMsg('');
                  setFeedback('');
                  setConfirmDeleteCoachId('');
                  setEditingUserEntry(target);
                  setUserEditPhone(target.phone || '');
                  setUserEditPin(target.pin || '');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] py-2.5 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar Tel / NIP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Visor de Foto en Pantalla Completa con Zoom */}
      {photoZoomUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col"
          onClick={() => {
            setPhotoZoomUrl('');
            setPhotoZoomScale(1);
          }}
        >
          <div
            className="pt-[max(env(safe-area-inset-top),12px)] px-4 pb-3 flex items-center justify-between gap-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Foto de perfil
              </div>
              <div className="text-sm font-black text-white truncate">
                {photoZoomName || 'Usuario'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPhotoZoomUrl('');
                setPhotoZoomScale(1);
              }}
              aria-label="Cerrar visor de foto"
              className="h-11 w-11 rounded-full border border-white/25 bg-white/15 text-white flex items-center justify-center hover:bg-white/25 active:scale-95 transition cursor-pointer shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            className="flex-1 overflow-auto flex items-center justify-center p-4 touch-pan-x touch-pan-y"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={photoZoomUrl}
              alt={photoZoomName || 'Foto ampliada'}
              onDoubleClick={() => setPhotoZoomScale((prev) => (prev === 1 ? 2 : 1))}
              onTouchEnd={() => {
                const now = Date.now();
                if (now - lastPhotoTapRef.current < 300) {
                  setPhotoZoomScale((prev) => (prev === 1 ? 2 : 1));
                  lastPhotoTapRef.current = 0;
                } else {
                  lastPhotoTapRef.current = now;
                }
              }}
              style={
                photoZoomScale === 1
                  ? { maxHeight: '72dvh', maxWidth: '100%', width: 'auto', height: 'auto' }
                  : { width: `${Math.round(photoZoomScale * 90)}vw`, maxWidth: 'none', height: 'auto' }
              }
              className="m-auto rounded-2xl object-contain select-none transition-all duration-150 shadow-2xl"
            />
          </div>

          <div
            className="pb-[max(env(safe-area-inset-bottom),16px)] px-4 pt-2 flex justify-center shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-zinc-900/90 backdrop-blur-md px-3 py-1.5 shadow-xl">
              <button
                type="button"
                aria-label="Alejar"
                onClick={() => {
                  const steps = [1, 1.5, 2, 3];
                  const idx = steps.indexOf(photoZoomScale);
                  setPhotoZoomScale(steps[Math.max(0, (idx === -1 ? 0 : idx) - 1)]);
                }}
                disabled={photoZoomScale <= 1}
                className="h-8 w-8 rounded-full bg-white/10 text-white flex items-center justify-center disabled:opacity-35 hover:bg-white/20 cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="text-xs font-mono font-bold text-white min-w-[44px] text-center tabular-nums">
                {Math.round(photoZoomScale * 100)}%
              </span>
              <button
                type="button"
                aria-label="Acercar"
                onClick={() => {
                  const steps = [1, 1.5, 2, 3];
                  const idx = steps.indexOf(photoZoomScale);
                  setPhotoZoomScale(steps[Math.min(steps.length - 1, (idx === -1 ? 0 : idx) + 1)]);
                }}
                disabled={photoZoomScale >= 3}
                className="h-8 w-8 rounded-full bg-white/10 text-white flex items-center justify-center disabled:opacity-35 hover:bg-white/20 cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setPhotoZoomScale(1)}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/15 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Restablecer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editor Directo de Teléfono (10 dígitos) y NIP (4 dígitos) */}
      {editingUserEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isSavingUserEdit) setEditingUserEntry(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (isSavingUserEdit) return;
              const cleanPhone = String(userEditPhone || '').replace(/\D/g, '');
              const cleanPin = String(userEditPin || '').replace(/\D/g, '');
              if (cleanPhone && cleanPhone.length !== 10) {
                setErrorMsg('El teléfono debe tener exactamente 10 dígitos.');
                return;
              }
              if (cleanPin && cleanPin.length !== 4) {
                setErrorMsg('El NIP debe tener exactamente 4 dígitos.');
                return;
              }
              if (!cleanPhone && !cleanPin) {
                setErrorMsg('Ingresa un teléfono (10 dígitos) o NIP (4 dígitos).');
                return;
              }
              setIsSavingUserEdit(true);
              setErrorMsg('');
              setFeedback('');
              try {
                const res = await updateUserPhoneAndPinInCloud({
                  targetType: editingUserEntry.targetType,
                  id: editingUserEntry.id,
                  phone: cleanPhone || undefined,
                  pin: cleanPin || undefined,
                });
                if (!res.ok) {
                  setErrorMsg(res.message);
                  return;
                }
                setFeedback(res.message);
                if (editingUserEntry.targetType === 'gym_coach' && res.record) {
                  setCoaches((prev) =>
                    prev.map((c) => (String(c.id) === String(editingUserEntry.id) ? res.record : c))
                  );
                } else if (editingUserEntry.targetType === 'member' && res.record) {
                  setMembers((prev) =>
                    prev.map((m) => (String(m.id) === String(editingUserEntry.id) ? res.record : m))
                  );
                }
                setEditingUserEntry(null);
              } finally {
                setIsSavingUserEdit(false);
              }
            }}
            className="w-full max-w-sm rounded-3xl border border-zinc-800 bg-[#141417] p-5 pb-6 max-h-[85dvh] overflow-y-auto text-white shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">{editingUserEntry.name}</h3>
                <p className="text-[11px] font-mono text-zinc-400">
                  {editingUserEntry.roleBadge} · {editingUserEntry.id}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingUserEdit}
                onClick={() => setEditingUserEntry(null)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-zinc-300 mb-1">
                  Teléfono (10 dígitos)
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={userEditPhone}
                  onChange={(e) => setUserEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder={editingUserEntry.phone || 'Ej. 9711160394'}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-300 mb-1">
                  NIP de acceso (4 dígitos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={userEditPin}
                  onChange={(e) => setUserEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={editingUserEntry.pin || 'Ej. 1234'}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-white tracking-widest"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSavingUserEdit}
                onClick={() => setEditingUserEntry(null)}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingUserEdit}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
              >
                {isSavingUserEdit ? 'Guardando...' : 'Guardar en Supabase'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Navegación inferior Mobile-First (6 pestañas SaaS) */}
      <nav
        aria-label="Navegación Super Admin"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800 bg-[#09090b]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-5xl mx-auto px-1 py-1.5 grid grid-cols-6 gap-0.5">
          {[
            { id: 'gyms', label: 'Gyms', icon: Building2 },
            { id: 'users', label: 'Usuarios', icon: Users },
            { id: 'routines', label: 'Rutinas', icon: Dumbbell },
            { id: 'wall', label: 'Muro', icon: Megaphone },
            { id: 'seasons', label: 'Premios', icon: Trophy },
            { id: 'support', label: 'Soporte', icon: LifeBuoy, badge: openTicketsCount },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-extrabold transition-all duration-200 active:scale-90 cursor-pointer ${
                  active ? 'text-[#DC2626]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span className="absolute top-0.5 right-2 rounded-full bg-[#DC2626] px-1 text-[9px] font-black text-white">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

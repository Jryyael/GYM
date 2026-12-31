import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  Copy,
  Crown,
  Dumbbell,
  ExternalLink,
  Film,
  Gift,
  Image as ImageIcon,
  KeyRound,
  LifeBuoy,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquare,
  MoreVertical,
  Package,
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
  closeSeasonAndCrownChampionInCloud,
  deactivateMembershipPlanInCloud,
  deleteCommunityCommentInCloud,
  deleteCommunityPostAsSuperAdminInCloud,
  deleteGlobalSponsoredPostInCloud,
  deleteGymCoachInCloud,
  deleteMemberRoutineInCloud,
  deleteOrDeactivateProductInCloud,
  deleteSeasonRouletteSuperAdminInCloud,
  ensureValidUuid,
  fetchAllCommunityForModerationInCloud,
  fetchGlobalSponsoredPostsFromCloud,
  fetchGymExercisesFromCloud,
  fetchGymStreakLeaderboardFromCloud,
  fetchMembershipPlansFromCloud,
  fetchProductsFromCloud,
  fetchSuperAdminDashboardDataFromCloud,
  fetchSupportTicketsFromCloud,
  getSupabaseClient,
  hydrateGymFromSupabaseRow,
  isGymSubscriptionBlocked,
  provisionNewGymSaasInCloud,
  resolveGymReceptionWhatsapp,
  saveGymOperationalConfigToCloud,
  signInSuperAdminWithSupabase,
  updateGymMascotConfigInCloud,
  updateGymStatusAndExpiryInCloud,
  updateMemberPrivilegesInCloud,
  updateSupportTicketReplyInCloud,
  updateUserPhoneAndPinInCloud,
  uploadAnnouncementImagesToStorage,
  uploadExerciseAnimationToStorage,
  uploadGymMascotAvatarToStorage,
  upsertGlobalSponsoredPostInCloud,
  upsertGymExerciseInCloud,
  upsertMemberRoutineInCloud,
  upsertMembershipPlansToCloud,
  upsertProductToCloud,
  upsertSeasonRouletteSuperAdminInCloud,
  verifySuperAdminByEmailInCloud,
} from '../services/syncEngine';
import {
  PLAN_DISCIPLINE_OPTIONS,
  getMexicoDateString,
  getPlanDisciplineBadgeMeta,
  normalizeMembershipPlans,
  normalizePlanDiscipline,
} from '../utils/memberEnrich';
import { slugifyGymName } from '../utils/tenantRouting';
import {
  applyWaImportActionsToDays,
  buildRoutineDaysFromParsedText,
  getWaDaysValidationStats,
  parseRoutineText,
} from '../utils/routineTextParser';
import SuperAdminWaPreview from './SuperAdminWaPreview';
import SuperAdminGiftModal from './SuperAdminGiftModal';
import ProductFormModal from './ProductFormModal';
import ObsidianHorseMascotSVG, { BLACK_HORSE_MASCOT_PRESET } from './ObsidianHorseMascotSVG';
import {
  ROUTINE_GOAL_OPTIONS,
  ROUTINE_TARGET_GENDER_OPTIONS,
  getRoutineGoalLabel,
  getRoutineTargetGenderLabel,
  normalizeRoutineGoalKey,
  normalizeRoutineTargetGender,
} from '../utils/workoutEngine';
import {
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_MUSCLE_GROUPS,
  normalizeExerciseAliases,
} from '../utils/exerciseCatalog';
import BlackHorseLogo from './BlackHorseLogo';

function cleanRoutineDisplayTitle(rawTitle = '') {
  return String(rawTitle || '')
    .replace(/(\(\s*\d+\s*d[ií]as?\s*\))(?:\s*\1)+/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const AVAILABLE_SKINS = [
  {
    id: 'gold_champion',
    label: 'Campeón Dorado',
    subtitle: 'Oro imperial & corona',
    badge: '👑 VIP',
    swatchClass: 'bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-900',
    borderActiveClass: 'border-amber-400/70 bg-amber-500/10 text-amber-100',
  },
  {
    id: 'obsidian_vip',
    label: 'Obsidian VIP',
    subtitle: 'Carbón metálico elite',
    badge: '🖤 VIP',
    swatchClass: 'bg-gradient-to-br from-slate-200 via-slate-500 to-zinc-950',
    borderActiveClass: 'border-slate-300/60 bg-slate-500/10 text-slate-100',
  },
  {
    id: 'blood_crimson',
    label: 'Blood Crimson',
    subtitle: 'Carmesí Black Horse Pro',
    badge: '🔥 PRO',
    swatchClass: 'bg-gradient-to-br from-red-400 via-[#E10600] to-red-950',
    borderActiveClass: 'border-red-500/70 bg-red-500/10 text-red-100',
  },
  {
    id: 'black_horse_pro',
    label: 'Black Horse Pro',
    subtitle: 'Acero y rojo edición pro',
    badge: '⚡ PRO',
    swatchClass: 'bg-gradient-to-br from-white via-zinc-600 to-[#E10600]',
    borderActiveClass: 'border-white/50 bg-white/10 text-white',
  },
];

const REAL_VIP_SKIN_SET = new Set(AVAILABLE_SKINS.map((s) => s.id));

function isRealVipMember(u) {
  if (!u || u.targetType !== 'member') return false;
  if (Number(u.maxRoutines) > 1) return true;
  const active = String(u.activeSkin || '').trim();
  if (active && REAL_VIP_SKIN_SET.has(active)) return true;
  if (Array.isArray(u.unlockedSkins)) {
    return u.unlockedSkins.some((sk) => REAL_VIP_SKIN_SET.has(String(sk || '').trim()));
  }
  return false;
}

function buildWhatsAppUrl(rawPhone, defaultMsg = '') {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const e164 = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${e164}${defaultMsg ? `?text=${encodeURIComponent(defaultMsg)}` : ''}`;
}

function formatMexicoDateTimeWithRelative(isoString) {
  if (!isoString) return { exact: '', relative: '' };
  const dateObj = new Date(isoString);
  if (Number.isNaN(dateObj.getTime())) return { exact: '', relative: '' };
  const exact = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dateObj);
  const diffSec = Math.max(0, Math.round((Date.now() - dateObj.getTime()) / 1000));
  let relative = 'Justo ahora';
  if (diffSec >= 86400) {
    const days = Math.floor(diffSec / 86400);
    relative = days === 1 ? 'Hace 1 día' : `Hace ${days} días`;
  } else if (diffSec >= 3600) {
    const hrs = Math.floor(diffSec / 3600);
    relative = `Hace ${hrs} h`;
  } else if (diffSec >= 60) {
    const mins = Math.floor(diffSec / 60);
    relative = `Hace ${mins} min`;
  }
  return { exact, relative };
}

function formatUtcToMexicoInputDateTime(isoString) {
  if (!isoString) {
    const d = new Date(Date.now() + 30 * 86400000);
    return d.toISOString().slice(0, 16);
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (v) => String(v).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(
    parsed.getHours()
  )}:${pad(parsed.getMinutes())}`;
}

function extractTicketPhone(ticket, gyms = []) {
  const direct = String(ticket?.phone || ticket?.user_phone || '').replace(/\D/g, '');
  if (direct.length >= 10) return direct.slice(-10);
  const rawDesc = String(ticket?.description || ticket?.message || '');
  const telMatch = rawDesc.match(/(?:tel|cel|whatsapp|phone|contacto)[^0-9]{0,8}(\+?\d[\d\s\-()]{8,16}\d)/i);
  if (telMatch) {
    const digits = telMatch[1].replace(/\D/g, '');
    if (digits.length >= 10) return digits.slice(-10);
  }
  const any10 = rawDesc.match(/\b(\d{10})\b/);
  if (any10) return any10[1];
  const matchedGym = gyms.find(
    (g) => String(g.id || g.gym_id) === String(ticket?.gym_id || '')
  );
  const ownerDigits = String(matchedGym?.owner_phone || '').replace(/\D/g, '');
  if (ownerDigits.length >= 10) return ownerDigits.slice(-10);
  return '';
}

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

  // Editor de suscripción / dueño y Mascota Asistente por gimnasio
  const [editingGym, setEditingGym] = useState(null);
  const [gymEditExpiry, setGymEditExpiry] = useState('');
  const [gymEditPlan, setGymEditPlan] = useState('Pro Mensual');
  const [gymEditOwnerName, setGymEditOwnerName] = useState('');
  const [gymEditOwnerPhone, setGymEditOwnerPhone] = useState('');
  const [gymEditReceptionWhatsapp, setGymEditReceptionWhatsapp] = useState('');
  const [isSavingGymEdit, setIsSavingGymEdit] = useState(false);
  const [gymEditMascotEnabled, setGymEditMascotEnabled] = useState(false);
  const [gymEditMascotName, setGymEditMascotName] = useState('');
  const [gymEditMascotAvatarUrl, setGymEditMascotAvatarUrl] = useState('');
  const [gymEditMascotImgFailed, setGymEditMascotImgFailed] = useState(false);
  const [isSavingMascotEdit, setIsSavingMascotEdit] = useState(false);
  const [isUploadingMascotAvatar, setIsUploadingMascotAvatar] = useState(false);
  const [mascotEditFeedback, setMascotEditFeedback] = useState('');
  const [mascotEditError, setMascotEditError] = useState('');

  // Gestor de planes por disciplina (Pesas | Zumba | Box | Mixto) por sucursal
  const [gymPlansModal, setGymPlansModal] = useState(null);

  const handleOpenGymPlansModal = async (gym) => {
    const gid = String(gym?.id || gym?.gym_id || 'default');
    setGymPlansModal({
      gym,
      gymId: gid,
      plans: [],
      filter: 'all',
      loading: true,
      saving: false,
      error: '',
    });
    const res = await fetchMembershipPlansFromCloud(gid);
    setGymPlansModal((prev) =>
      prev && prev.gymId === gid
        ? {
            ...prev,
            loading: false,
            plans: Array.isArray(res?.plans) ? res.plans : normalizeMembershipPlans([]),
            error: res?.ok ? '' : res?.message || 'No se pudieron cargar los planes.',
          }
        : prev
    );
  };

  // Gestor sincronizado de Barra & Suplementos / Productos por sucursal (gym_products / products)
  const [gymProductsModal, setGymProductsModal] = useState(null);
  const [editingGymProductState, setEditingGymProductState] = useState(null); // { open: boolean, product: object|null }

  const handleOpenGymProductsModal = async (gym) => {
    const gid = String(gym?.id || gym?.gym_id || 'default');
    setEditingGymProductState(null);
    setGymProductsModal({
      gym,
      gymId: gid,
      products: [],
      loading: true,
      error: '',
    });
    const res = await fetchProductsFromCloud(gid, { readOnly: true });
    setGymProductsModal((prev) =>
      prev && prev.gymId === gid
        ? {
            ...prev,
            loading: false,
            products: Array.isArray(res?.products) ? res.products : [],
            error: res?.ok ? '' : 'No se pudieron cargar los productos de la sucursal.',
          }
        : prev
    );
  };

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
  const [legacyRoutineCoachName, setLegacyRoutineCoachName] = useState('');
  const [routineActiveDayIdx, setRoutineActiveDayIdx] = useState(0);
  const [routineCloneMemberQuery, setRoutineCloneMemberQuery] = useState('');
  const [routineCloneTargetId, setRoutineCloneTargetId] = useState('');
  const [routineExerciseSearch, setRoutineExerciseSearch] = useState('');
  const [routineEditWaMode, setRoutineEditWaMode] = useState('none'); // 'none' | 'all' | 'day'
  const [routineEditWaText, setRoutineEditWaText] = useState('');
  const [routineEditWaActions, setRoutineEditWaActions] = useState({});
  const [routineEditConfirmDeleteDayIdx, setRoutineEditConfirmDeleteDayIdx] = useState(null);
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

  // Inspección de rutinas + Gestor Pro del Catálogo (gym_exercises)
  const [routineGymFilter, setRoutineGymFilter] = useState('all');
  const [routineCoachFilter, setRoutineCoachFilter] = useState('all'); // 'all' | 'official' | <coach.id>
  const [routineSearch, setRoutineSearch] = useState('');
  const [routinesSubTab, setRoutinesSubTab] = useState('templates'); // 'templates' | 'members' | 'catalog'
  const [exerciseVideoSearch, setExerciseVideoSearch] = useState('');
  const [exerciseMuscleFilter, setExerciseMuscleFilter] = useState('all');
  const [exerciseEquipmentFilter, setExerciseEquipmentFilter] = useState('all');
  const [exerciseVideoFilter, setExerciseVideoFilter] = useState('all'); // 'all' | 'with_video' | 'no_video'
  const [uploadingExerciseId, setUploadingExerciseId] = useState('');
  const [exerciseSizeWarning, setExerciseSizeWarning] = useState('');
  const [editingCatalogExercise, setEditingCatalogExercise] = useState(null);
  const [isSavingCatalogExercise, setIsSavingCatalogExercise] = useState(false);

  // Constructor + Nueva Rutina (WhatsApp / Manual) y confirmación de borrado rápido
  const [routineCardDeleteTarget, setRoutineCardDeleteTarget] = useState(null);
  const [isDeletingCardRoutine, setIsDeletingCardRoutine] = useState(false);
  const [newRoutineModalOpen, setNewRoutineModalOpen] = useState(false);
  const [newRoutineMode, setNewRoutineMode] = useState('whatsapp'); // 'whatsapp' | 'manual'
  const [newRoutineTargetKind, setNewRoutineTargetKind] = useState('template'); // 'template' | 'member'
  const [newRoutineGymId, setNewRoutineGymId] = useState('default');
  const [newRoutineMemberQuery, setNewRoutineMemberQuery] = useState('');
  const [newRoutineMemberId, setNewRoutineMemberId] = useState('');
  const [newRoutineCoachId, setNewRoutineCoachId] = useState('');
  const [newRoutineTitle, setNewRoutineTitle] = useState('');
  const [newRoutineTargetGender, setNewRoutineTargetGender] = useState('unisex');
  const [newRoutineGoal, setNewRoutineGoal] = useState('general');
  const [newRoutineWaText, setNewRoutineWaText] = useState('');
  const [waNewRoutineActions, setWaNewRoutineActions] = useState({});
  const [newRoutineManualDays, setNewRoutineManualDays] = useState([
    { dayIndex: 1, label: 'Día 1', focus: 'Fuerza / Hipertrofia', exercises: [] },
  ]);
  const [newRoutineManualActiveDayIdx, setNewRoutineManualActiveDayIdx] = useState(0);
  const [newRoutineManualExSearch, setNewRoutineManualExSearch] = useState('');
  const [isSavingNewRoutine, setIsSavingNewRoutine] = useState(false);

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
  const [giftTargetUser, setGiftTargetUser] = useState(null);

  // Pestaña Muro: Anuncios patrocinados globales + Moderación de comunidad
  const [wallSubTab, setWallSubTab] = useState('sponsored'); // 'sponsored' | 'moderation'
  const [sponsoredPosts, setSponsoredPosts] = useState([]);
  const [moderationPosts, setModerationPosts] = useState([]);
  const [moderationComments, setModerationComments] = useState([]);
  const [moderationGymFilter, setModerationGymFilter] = useState('all');
  const [moderationKindFilter, setModerationKindFilter] = useState('all'); // 'all' | 'anonymous' | 'posts' | 'comments'
  const [moderationSearch, setModerationSearch] = useState('');
  const [moderationSelectedKeys, setModerationSelectedKeys] = useState([]);
  const [moderationConfirmBulkDelete, setModerationConfirmBulkDelete] = useState(false);
  const [isBulkDeletingModeration, setIsBulkDeletingModeration] = useState(false);
  const [isLoadingWallAdmin, setIsLoadingWallAdmin] = useState(false);
  const [sponsoredModalOpen, setSponsoredModalOpen] = useState(false);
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

  // V2: Estados de Gyms, Usuarios, Premios y Acciones Confirmadas
  const [gymsStatusFilter, setGymsStatusFilter] = useState('all'); // 'all' | 'active' | 'attention'
  const [gymMenuOpenId, setGymMenuOpenId] = useState('');
  const [gymConfirmAction, setGymConfirmAction] = useState(null);
  const [isRunningGymConfirmAction, setIsRunningGymConfirmAction] = useState(false);
  const [copiedUserId, setCopiedUserId] = useState('');
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [isSavingSeason, setIsSavingSeason] = useState(false);
  const [isSavingGymForm, setIsSavingGymForm] = useState(false);
  const [seasonConfirmAction, setSeasonConfirmAction] = useState(null);
  const [isRunningSeasonAction, setIsRunningSeasonAction] = useState(false);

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
      setSponsoredModalOpen(false);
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
    if (sponsoredIdDraft === ad.id) {
      resetSponsoredForm();
      setSponsoredModalOpen(false);
    }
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
    const key = `${kind}:${item.id}`;
    setModerationSelectedKeys((prev) => prev.filter((k) => k !== key));
    if (kind === 'comment') {
      setModerationComments((prev) => prev.filter((c) => c.id !== item.id));
    } else {
      setModerationPosts((prev) => prev.filter((p) => p.id !== item.id));
    }
  };

  const handleBulkDeleteModeration = async () => {
    if (moderationSelectedKeys.length === 0 || isBulkDeletingModeration) return;
    setIsBulkDeletingModeration(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const deletedPostIds = new Set();
      const deletedCommentIds = new Set();
      let failCount = 0;
      for (const key of moderationSelectedKeys) {
        const [kind, ...rest] = String(key).split(':');
        const id = rest.join(':');
        if (!id) continue;
        const res =
          kind === 'comment'
            ? await deleteCommunityCommentInCloud(id)
            : await deleteCommunityPostAsSuperAdminInCloud(id);
        if (res?.ok) {
          if (kind === 'comment') deletedCommentIds.add(id);
          else deletedPostIds.add(id);
        } else {
          failCount += 1;
        }
      }
      if (deletedCommentIds.size > 0) {
        setModerationComments((prev) => prev.filter((c) => !deletedCommentIds.has(String(c.id))));
      }
      if (deletedPostIds.size > 0) {
        setModerationPosts((prev) => prev.filter((p) => !deletedPostIds.has(String(p.id))));
      }
      const totalDeleted = deletedPostIds.size + deletedCommentIds.size;
      setModerationSelectedKeys([]);
      setModerationConfirmBulkDelete(false);
      if (failCount > 0) {
        setErrorMsg(`Se eliminaron ${totalDeleted} elemento(s), ${failCount} fallaron.`);
      } else {
        setFeedback(`${totalDeleted} elemento(s) eliminados del Muro ✓`);
      }
    } finally {
      setIsBulkDeletingModeration(false);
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
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'gyms' },
        (payload) => {
          const nextRow = payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null;
          if (!nextRow || !active) return;
          const hydrated = hydrateGymFromSupabaseRow(nextRow);
          setGyms((prev) =>
            prev.map((g) => (String(g.id) === String(hydrated.id) ? hydrated : g))
          );
          setEditingGym((prev) => {
            if (!prev || String(prev.id) !== String(hydrated.id)) return prev;
            setGymEditReceptionWhatsapp(resolveGymReceptionWhatsapp(hydrated));
            return hydrated;
          });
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

  const gymAttentionCount =
    gymSubscriptionStats.expiringSoonCount + gymSubscriptionStats.blockedOrExpiredCount;

  const visibleGyms = useMemo(() => {
    if (gymsStatusFilter === 'all') return gyms;
    const todayMexico = getMexicoDateString();
    const todayMs = new Date(`${todayMexico}T12:00:00`).getTime();
    return gyms.filter((g) => {
      const blocked = isGymSubscriptionBlocked(g, todayMexico);
      if (gymsStatusFilter === 'active') return !blocked;
      if (blocked) return true;
      const expISO = String(g.expires_at || g.vigenciaISO || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expISO)) return false;
      const expMs = new Date(`${expISO}T12:00:00`).getTime();
      const diffDays = Math.round((expMs - todayMs) / 86400000);
      return diffDays >= 0 && diffDays <= 7;
    });
  }, [gyms, gymsStatusFilter]);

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

  const catalogMuscleOptions = useMemo(() => {
    const map = new Map();
    [...(EXERCISE_MUSCLE_GROUPS || []), ...exercises.map((e) => e?.muscle_group)].forEach(
      (raw) => {
        const val = String(raw || '').trim();
        if (!val) return;
        const key = val
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        if (!map.has(key)) map.set(key, val);
      }
    );
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es'));
  }, [exercises]);

  const catalogEquipmentOptions = useMemo(() => {
    const map = new Map();
    [...(EXERCISE_EQUIPMENT_TYPES || []), ...exercises.map((e) => e?.equipment_type)].forEach(
      (raw) => {
        const val = String(raw || '').trim();
        if (!val) return;
        const key = val
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        if (!map.has(key)) map.set(key, val);
      }
    );
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es'));
  }, [exercises]);

  const filteredExercisesForVideos = useMemo(() => {
    const norm = (s = '') =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const q = norm(exerciseVideoSearch);
    const muscleTarget = norm(exerciseMuscleFilter);
    const equipTarget = norm(exerciseEquipmentFilter);
    return exercises.filter((ex) => {
      if (!ex || ex.is_active === false) return false;
      const hasVideo = Boolean(String(ex.animation_url || '').trim());
      if (exerciseVideoFilter === 'with_video' && !hasVideo) return false;
      if (exerciseVideoFilter === 'no_video' && hasVideo) return false;
      if (exerciseMuscleFilter !== 'all' && norm(ex.muscle_group) !== muscleTarget) {
        return false;
      }
      if (exerciseEquipmentFilter !== 'all' && norm(ex.equipment_type) !== equipTarget) {
        return false;
      }
      if (!q) return true;
      const hay = norm(
        `${ex.name || ''} ${ex.muscle_group || ''} ${ex.equipment_type || ''} ${
          ex.machine_name || ''
        }`
      );
      return hay.includes(q);
    });
  }, [
    exercises,
    exerciseVideoSearch,
    exerciseVideoFilter,
    exerciseMuscleFilter,
    exerciseEquipmentFilter,
  ]);

  const activeExercisesCatalogForParser = useMemo(
    () =>
      exercises
        .filter((ex) => ex && ex.is_active !== false)
        .map((ex) => ({
          id: ex.id,
          name: ex.name,
          muscle_group: ex.muscle_group || 'General',
          category: ex.muscle_group || 'General',
          equipment_type: ex.equipment_type || 'Máquina',
          machine_name: ex.machine_name || '',
          equipment_key: ex.equipment_key || '',
          movement_pattern: ex.movement_pattern || '',
          aliases: normalizeExerciseAliases(ex.aliases),
          animation_url: ex.animation_url || '',
          sourceType: 'catalog',
        })),
    [exercises]
  );

  const waNewRoutineParsed = useMemo(() => {
    const raw = String(newRoutineWaText || '').trim();
    if (!raw) return null;
    return parseRoutineText(raw, activeExercisesCatalogForParser);
  }, [newRoutineWaText, activeExercisesCatalogForParser]);

  const waNewRoutineDays = useMemo(() => {
    if (!waNewRoutineParsed) return [];
    const baseDays = buildRoutineDaysFromParsedText(waNewRoutineParsed);
    return applyWaImportActionsToDays(baseDays, waNewRoutineActions);
  }, [waNewRoutineParsed, waNewRoutineActions]);

  const waNewRoutineStats = useMemo(
    () => getWaDaysValidationStats(waNewRoutineDays),
    [waNewRoutineDays]
  );

  const handleQuickCreateCatalogExerciseForWa = async (setActionsMap, slotKey, draft) => {
    const cleanName = String(draft?.name || '').trim();
    if (!cleanName) return { ok: false, message: 'Escribe un nombre válido.' };
    const payload = {
      id: ensureValidUuid(),
      gym_id: 'global',
      name: cleanName,
      muscle_group: String(draft?.muscle_group || catalogMuscleOptions[0] || 'Pecho').trim(),
      equipment_type: String(draft?.equipment_type || catalogEquipmentOptions[0] || 'Máquina').trim(),
      aliases: [],
      is_active: true,
    };
    const res = await upsertGymExerciseInCloud(payload);
    if (!res?.ok || !res.exercise) {
      return {
        ok: false,
        message: res?.message || 'Error al crear ejercicio en catálogo global.',
      };
    }
    const saved = res.exercise;
    setExercises((prev) => {
      const exists = prev.some((row) => String(row.id) === String(saved.id));
      return exists
        ? prev.map((row) => (String(row.id) === String(saved.id) ? saved : row))
        : [saved, ...prev];
    });
    setActionsMap((prev) => ({
      ...prev,
      [slotKey]: { type: 'pick', exercise: saved },
    }));
    setFeedback(`✓ "${saved.name}" creado en catálogo global y validado.`);
    return { ok: true, exercise: saved };
  };

  const newRoutineMemberCandidates = useMemo(() => {
    const q = String(newRoutineMemberQuery || '').trim().toLowerCase();
    return members
      .filter((m) => {
        if (newRoutineGymId && newRoutineGymId !== 'all') {
          const gid = String(m.gym_id || 'default');
          if (gid !== newRoutineGymId && !(newRoutineGymId === 'default' && gid === 'black-horse')) {
            return false;
          }
        }
        if (!q) return true;
        return `${m.id || ''} ${m.nombre || m.name || ''} ${m.telefono || m.phone || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 20);
  }, [members, newRoutineMemberQuery, newRoutineGymId]);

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
      setFeedback(
        savedUrl
          ? `✓ Media guardada para "${ex.name}"`
          : `✓ Media quitada de "${ex.name}"`
      );
    } finally {
      setUploadingExerciseId('');
    }
  };

  const handleUploadExerciseAnimationFile = async (ex, file, onUrlUploaded = null) => {
    if (!file) return;
    const targetId = ex?.id ? String(ex.id) : 'new-exercise';
    if (file.size > 2.5 * 1024 * 1024) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      setExerciseSizeWarning(
        `Aviso: "${file.name}" pesa ${mb} MB (> 2.5 MB). Se recomienda usar MP4 o WebM ligero para cuidar tu Storage.`
      );
    } else {
      setExerciseSizeWarning('');
    }
    setUploadingExerciseId(targetId);
    setErrorMsg('');
    setFeedback('');
    try {
      const upRes = await uploadExerciseAnimationToStorage(file, targetId);
      if (!upRes.ok || !upRes.publicUrl) {
        setErrorMsg(upRes.errorMessage || 'Error subiendo media al bucket exercise-animations.');
        return;
      }
      if (typeof onUrlUploaded === 'function') {
        onUrlUploaded(upRes.publicUrl);
        setFeedback('✓ Media subida al Storage. Guarda el ejercicio para confirmar.');
        return;
      }
      if (!ex?.id) return;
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
      setFeedback(`✓ Media subida y guardada en "${ex.name}"`);
    } finally {
      setUploadingExerciseId('');
    }
  };

  const handleOpenNewExerciseModal = () => {
    setExerciseSizeWarning('');
    setEditingCatalogExercise({
      id: '',
      gym_id: 'global',
      name: '',
      muscle_group: catalogMuscleOptions[0] || 'Pecho',
      equipment_type: catalogEquipmentOptions[0] || 'Máquina',
      machine_name: '',
      aliasesText: '',
      movement_pattern: '',
      equipment_key: '',
      min_level: '',
      avoidInjuriesText: '',
      is_compound: false,
      high_lumbar_load: false,
      animation_url: '',
      is_active: true,
    });
  };

  const handleOpenEditCatalogExercise = (ex) => {
    if (!ex) return;
    setExerciseSizeWarning('');
    const aliasesArr = normalizeExerciseAliases(ex.aliases);
    const avoidArr = Array.isArray(ex.avoid_injuries)
      ? ex.avoid_injuries
      : typeof ex.avoid_injuries === 'string' && ex.avoid_injuries.trim()
      ? ex.avoid_injuries.split(/[,|]+/).map((s) => s.trim()).filter(Boolean)
      : [];
    setEditingCatalogExercise({
      id: String(ex.id || ''),
      gym_id: String(ex.gym_id || 'global'),
      name: String(ex.name || ''),
      muscle_group: String(ex.muscle_group || 'General'),
      equipment_type: String(ex.equipment_type || 'Máquina'),
      machine_name: String(ex.machine_name || ''),
      aliasesText: aliasesArr.join(', '),
      movement_pattern: String(ex.movement_pattern || ''),
      equipment_key: String(ex.equipment_key || ''),
      min_level: String(ex.min_level || ''),
      avoidInjuriesText: avoidArr.join(', '),
      is_compound: Boolean(ex.is_compound),
      high_lumbar_load: Boolean(ex.high_lumbar_load),
      animation_url: String(ex.animation_url || ''),
      is_active: ex.is_active !== false,
      created_at: ex.created_at || undefined,
    });
  };

  const handleSaveCatalogExerciseModal = async (e) => {
    e.preventDefault();
    if (!editingCatalogExercise || isSavingCatalogExercise) return;
    const cleanName = String(editingCatalogExercise.name || '').trim();
    if (!cleanName) {
      setErrorMsg('Escribe el nombre del ejercicio.');
      return;
    }
    setIsSavingCatalogExercise(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const payload = {
        ...(editingCatalogExercise.id ? { id: editingCatalogExercise.id } : {}),
        ...(editingCatalogExercise.created_at
          ? { created_at: editingCatalogExercise.created_at }
          : {}),
        gym_id: String(editingCatalogExercise.gym_id || 'global').trim() || 'global',
        name: cleanName,
        muscle_group: String(editingCatalogExercise.muscle_group || 'General').trim(),
        equipment_type: String(editingCatalogExercise.equipment_type || 'Máquina').trim(),
        machine_name: String(editingCatalogExercise.machine_name || '').trim() || null,
        aliases: normalizeExerciseAliases(editingCatalogExercise.aliasesText || ''),
        movement_pattern: String(editingCatalogExercise.movement_pattern || '').trim() || null,
        equipment_key: String(editingCatalogExercise.equipment_key || '').trim() || null,
        min_level: String(editingCatalogExercise.min_level || '').trim() || null,
        avoid_injuries: String(editingCatalogExercise.avoidInjuriesText || '')
          .split(/[,|]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        is_compound: Boolean(editingCatalogExercise.is_compound),
        high_lumbar_load: Boolean(editingCatalogExercise.high_lumbar_load),
        animation_url: String(editingCatalogExercise.animation_url || '').trim() || null,
        is_active: editingCatalogExercise.is_active !== false,
      };
      const res = await upsertGymExerciseInCloud(payload);
      if (!res?.ok || !res.exercise) {
        setErrorMsg(res?.message || 'Error guardando ejercicio en gym_exercises.');
        return;
      }
      const saved = res.exercise;
      setExercises((prev) => {
        const exists = prev.some((row) => String(row.id) === String(saved.id));
        if (exists) {
          return prev.map((row) => (String(row.id) === String(saved.id) ? saved : row));
        }
        return [saved, ...prev];
      });
      setEditingCatalogExercise(null);
      setFeedback(
        editingCatalogExercise.id
          ? `✓ "${saved.name}" actualizado conservando su ID.`
          : `✓ Nuevo ejercicio "${saved.name}" agregado al catálogo.`
      );
    } finally {
      setIsSavingCatalogExercise(false);
    }
  };

  const handleOpenNewRoutineModal = (defaultKind = 'template') => {
    const resolvedGym =
      routineGymFilter && routineGymFilter !== 'all' ? routineGymFilter : 'default';
    setNewRoutineTargetKind(defaultKind === 'member' ? 'member' : 'template');
    setNewRoutineMode('whatsapp');
    setNewRoutineGymId(resolvedGym);
    setNewRoutineMemberQuery('');
    setNewRoutineMemberId('');
    setNewRoutineCoachId('');
    setNewRoutineTitle('');
    setNewRoutineTargetGender('unisex');
    setNewRoutineGoal('general');
    setNewRoutineWaText('');
    setWaNewRoutineActions({});
    setNewRoutineManualDays([
      { dayIndex: 1, label: 'Día 1', focus: 'Pecho y Tríceps', exercises: [] },
    ]);
    setNewRoutineManualActiveDayIdx(0);
    setNewRoutineManualExSearch('');
    setNewRoutineModalOpen(true);
  };

  const handleSaveNewRoutineModal = async (e) => {
    e.preventDefault();
    if (isSavingNewRoutine) return;
    setErrorMsg('');
    setFeedback('');

    if (newRoutineMode === 'whatsapp' && waNewRoutineStats.unresolved > 0) {
      setErrorMsg(
        `Resuelve ${waNewRoutineStats.unresolved} ejercicio(s) sin validar antes de guardar.`
      );
      return;
    }

    const sourceDays =
      newRoutineMode === 'whatsapp'
        ? waNewRoutineDays
        : newRoutineManualDays.filter((d) => Array.isArray(d.exercises) && d.exercises.length > 0);

    if (!Array.isArray(sourceDays) || sourceDays.length === 0) {
      setErrorMsg(
        newRoutineMode === 'whatsapp'
          ? 'Pega primero una rutina de WhatsApp con al menos 1 día y 1 ejercicio válido.'
          : 'Agrega al menos 1 día con 1 ejercicio antes de guardar.'
      );
      return;
    }

    const isGeneral = newRoutineTargetKind === 'template';
    let targetMember = null;
    if (!isGeneral) {
      targetMember = members.find((m) => String(m.id) === String(newRoutineMemberId));
      if (!targetMember) {
        setErrorMsg('Selecciona un socio para asignarle la rutina.');
        return;
      }
    }

    const targetGym = isGeneral
      ? newRoutineGymId || 'default'
      : targetMember?.gym_id || newRoutineGymId || 'default';
    const normalizedDays = sourceDays.slice(0, 7).map((d, idx) => ({
      ...d,
      dayIndex: idx + 1,
      label: d.label || `Día ${idx + 1}`,
      focus: d.focus || d.label || `Día ${idx + 1}`,
      exercises: (d.exercises || []).map((ex) => {
        const realExId = String(ex.exercise_id || ex.id || '').trim();
        return {
          ...ex,
          ...(realExId && !realExId.startsWith('CUSTOM-WA-')
            ? { id: realExId, exercise_id: realExId }
            : {}),
        };
      }),
    }));
    const hasMissingId =
      newRoutineMode === 'whatsapp' &&
      normalizedDays.some((d) =>
        (d.exercises || []).some(
          (ex) => !ex.exercise_id || String(ex.id || '').startsWith('CUSTOM-WA-')
        )
      );
    if (hasMissingId) {
      setErrorMsg('Todos los ejercicios importados deben quedar ligados al catálogo oficial.');
      return;
    }
    const defaultTitle = isGeneral
      ? `Plantilla ${normalizedDays.length} días`
      : `Rutina ${targetMember?.nombre || targetMember?.name || 'Socio'}`;
    const finalTitle = cleanRoutineDisplayTitle(newRoutineTitle.trim() || defaultTitle);
    const selectedNewCoach = coaches.find(
      (c) => String(c.id || '').trim() === String(newRoutineCoachId || '').trim()
    );
    const coachDisplay = selectedNewCoach
      ? String(selectedNewCoach.name || 'Coach').trim()
      : 'Oficial del Gimnasio';
    const coachRole =
      selectedNewCoach && String(selectedNewCoach.role_type || '').toLowerCase() !== 'admin'
        ? 'Coach'
        : 'Admin';

    setIsSavingNewRoutine(true);
    try {
      const payload = {
        id: ensureValidUuid(),
        gym_id: targetGym,
        is_general: isGeneral,
        ...(isGeneral ? { forceNewTemplate: true } : {}),
        member_id: isGeneral ? null : targetMember.id,
        member_name: isGeneral
          ? null
          : targetMember.nombre || targetMember.name || targetMember.id,
        title: finalTitle,
        target_gender: normalizeRoutineTargetGender(newRoutineTargetGender),
        goal: normalizeRoutineGoalKey(newRoutineGoal),
        coach_id: selectedNewCoach ? String(selectedNewCoach.id) : null,
        coach_name: coachDisplay,
        assigned_by_role: coachRole,
        assigned_by_name: coachDisplay,
        days_per_week: normalizedDays.length,
        days: normalizedDays,
        days_config: normalizedDays,
        updated_at: new Date().toISOString(),
      };
      const res = await upsertMemberRoutineInCloud(payload, targetGym);
      if (!res?.ok) {
        setErrorMsg(res?.message || 'No se pudo guardar la rutina en member_routines.');
        return;
      }
      setFeedback(
        isGeneral
          ? `✓ Plantilla "${finalTitle}" guardada en la nube.`
          : `✓ Rutina "${finalTitle}" asignada a ${payload.member_name}.`
      );
      setNewRoutineModalOpen(false);
      setRoutinesSubTab(isGeneral ? 'templates' : 'members');
      await loadDashboard();
    } finally {
      setIsSavingNewRoutine(false);
    }
  };

  const handleCloneToGeneralTemplate = async (routineItem) => {
    if (!routineItem || isSavingRoutineModal) return;
    setErrorMsg('');
    setFeedback('');
    const baseTitle = cleanRoutineDisplayTitle(routineItem.title || 'Rutina Black Horse');
    const templateTitle = /\bplantilla\b/i.test(baseTitle)
      ? baseTitle
      : `${baseTitle} (Plantilla)`;
    const validDays = (Array.isArray(routineItem.days) ? routineItem.days : []).filter(
      (d) => Array.isArray(d?.exercises) && d.exercises.length > 0
    );
    const payload = {
      ...routineItem,
      id: ensureValidUuid(),
      gym_id: routineItem.gym_id || 'default',
      is_general: true,
      member_id: null,
      member_name: null,
      title: templateTitle,
      days_per_week: Math.max(1, validDays.length || Number(routineItem.days_per_week) || 1),
      days: validDays.length > 0 ? validDays : routineItem.days || [],
      days_config: validDays.length > 0 ? validDays : routineItem.days || [],
      assigned_by_role: 'admin',
      assigned_by_name: authorizedMember?.nombre || 'Super Admin',
      updated_at: new Date().toISOString(),
    };
    const res = await upsertMemberRoutineInCloud(payload, payload.gym_id);
    if (!res?.ok) {
      setErrorMsg(res?.message || 'No se pudo clonar como plantilla.');
      return;
    }
    setFeedback(`✓ "${templateTitle}" guardada en Plantillas.`);
    setRoutinesSubTab('templates');
    await loadDashboard();
  };

  const handleConfirmDeleteCardRoutine = async () => {
    if (!routineCardDeleteTarget?.id || isDeletingCardRoutine) return;
    setIsDeletingCardRoutine(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await deleteMemberRoutineInCloud(
        routineCardDeleteTarget.id,
        routineCardDeleteTarget.gym_id
      );
      if (!res?.ok) {
        setErrorMsg(res?.message || 'No se pudo eliminar la rutina.');
        return;
      }
      setRoutines((prev) =>
        prev.filter((it) => String(it.id) !== String(routineCardDeleteTarget.id))
      );
      setFeedback(res.message || 'Rutina eliminada ✓');
      setRoutineCardDeleteTarget(null);
      await loadDashboard();
    } finally {
      setIsDeletingCardRoutine(false);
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

  const routineEditWaParsed = useMemo(() => {
    const raw = String(routineEditWaText || '').trim();
    if (!raw) return null;
    return parseRoutineText(raw, activeExercisesCatalogForParser);
  }, [routineEditWaText, activeExercisesCatalogForParser]);

  const routineEditWaDays = useMemo(() => {
    if (!routineEditWaParsed) return [];
    const baseDays = buildRoutineDaysFromParsedText(routineEditWaParsed);
    return applyWaImportActionsToDays(baseDays, routineEditWaActions);
  }, [routineEditWaParsed, routineEditWaActions]);

  const routineEditWaTargetDays = useMemo(
    () => (routineEditWaMode === 'day' ? routineEditWaDays.slice(0, 1) : routineEditWaDays),
    [routineEditWaMode, routineEditWaDays]
  );

  const routineEditWaStats = useMemo(
    () => getWaDaysValidationStats(routineEditWaTargetDays),
    [routineEditWaTargetDays]
  );

  const handleApplyWaReplaceAllInEditModal = () => {
    if (!routineDraft || routineEditWaDays.length === 0) return;
    if (routineEditWaStats.unresolved > 0) {
      setErrorMsg(
        `Resuelve ${routineEditWaStats.unresolved} ejercicio(s) sin validar antes de aplicar.`
      );
      return;
    }
    const normalized = routineEditWaDays.slice(0, 7).map((d, idx) => ({
      ...d,
      dayIndex: idx + 1,
      label: d.label || `Día ${idx + 1}`,
      focus: d.focus || d.label || `Día ${idx + 1}`,
    }));
    setRoutineDraft((prev) =>
      prev
        ? {
            ...prev,
            days_per_week: normalized.length,
            days: normalized,
            days_config: normalized,
          }
        : prev
    );
    setRoutineActiveDayIdx(0);
    setRoutineEditWaMode('none');
    setRoutineEditWaText('');
    setRoutineEditWaActions({});
    setRoutineEditWaActions({});
    setFeedback(`✓ ${normalized.length} día(s) cargados desde WhatsApp (presiona Guardar para confirmar).`);
  };

  const handleApplyWaReplaceDayInEditModal = () => {
    if (!routineDraft || routineEditWaDays.length === 0) return;
    if (routineEditWaStats.unresolved > 0) {
      setErrorMsg(
        `Resuelve ${routineEditWaStats.unresolved} ejercicio(s) sin validar antes de aplicar.`
      );
      return;
    }
    const parsedDay = routineEditWaDays[0];
    if (!parsedDay || !Array.isArray(parsedDay.exercises) || parsedDay.exercises.length === 0) return;
    setRoutineDraft((prev) => {
      if (!prev || !Array.isArray(prev.days)) return prev;
      const nextDays = prev.days.map((d, idx) => {
        if (idx !== routineActiveDayIdx) return d;
        const nextFocus =
          parsedDay.focus && !/^d[ií]a\s+\d+$/i.test(parsedDay.focus.trim())
            ? parsedDay.focus
            : d.focus;
        return {
          ...d,
          focus: nextFocus || d.focus || d.label,
          ...(Array.isArray(parsedDay.dayNotes) && parsedDay.dayNotes.length > 0
            ? { dayNotes: parsedDay.dayNotes, notes: parsedDay.dayNotes.join(' · ') }
            : {}),
          exercises: parsedDay.exercises,
        };
      });
      return {
        ...prev,
        days: nextDays,
        days_config: nextDays,
      };
    });
    setRoutineEditWaMode('none');
    setRoutineEditWaText('');
    setRoutineEditWaActions({});
    setRoutineEditWaActions({});
    setFeedback('✓ Ejercicios del día reemplazados desde WhatsApp (presiona Guardar para confirmar).');
  };

  const handleAddDayInEditModal = () => {
    if (!routineDraft) return;
    const currentDays = Array.isArray(routineDraft.days) ? routineDraft.days : [];
    if (currentDays.length >= 7) return;
    const nextIdx = currentDays.length;
    const nextDays = [
      ...currentDays,
      {
        dayIndex: nextIdx + 1,
        label: `Día ${nextIdx + 1}`,
        focus: `Día ${nextIdx + 1}`,
        exercises: [],
      },
    ];
    setRoutineDraft((prev) =>
      prev
        ? {
            ...prev,
            days_per_week: nextDays.length,
            days: nextDays,
            days_config: nextDays,
          }
        : prev
    );
    setRoutineActiveDayIdx(nextIdx);
    setRoutineEditConfirmDeleteDayIdx(null);
  };

  const handleDuplicateDayInEditModal = () => {
    if (!routineDraft) return;
    const currentDays = Array.isArray(routineDraft.days) ? routineDraft.days : [];
    if (currentDays.length >= 7) return;
    const srcDay = currentDays[routineActiveDayIdx];
    if (!srcDay) return;
    const stamp = Date.now().toString(36);
    const nextIdx = currentDays.length;
    const clonedExercises = (Array.isArray(srcDay.exercises) ? srcDay.exercises : []).map(
      (ex, eIdx) => ({
        ...ex,
        uid: `SA-CPY-${stamp}-${nextIdx + 1}-${eIdx + 1}`,
      })
    );
    const nextDays = [
      ...currentDays,
      {
        ...srcDay,
        dayIndex: nextIdx + 1,
        label: `Día ${nextIdx + 1}`,
        focus: `${String(srcDay.focus || srcDay.label || `Día ${routineActiveDayIdx + 1}`).trim()} (Copia)`,
        exercises: clonedExercises,
      },
    ];
    setRoutineDraft((prev) =>
      prev
        ? {
            ...prev,
            days_per_week: nextDays.length,
            days: nextDays,
            days_config: nextDays,
          }
        : prev
    );
    setRoutineActiveDayIdx(nextIdx);
    setRoutineEditConfirmDeleteDayIdx(null);
  };

  const handleDeleteDayInEditModal = (dayIdxToRemove) => {
    if (!routineDraft) return;
    const currentDays = Array.isArray(routineDraft.days) ? routineDraft.days : [];
    if (currentDays.length <= 1) return;
    const nextDays = currentDays
      .filter((_, idx) => idx !== dayIdxToRemove)
      .map((d, idx) => ({
        ...d,
        dayIndex: idx + 1,
        label: `Día ${idx + 1}`,
      }));
    setRoutineDraft((prev) =>
      prev
        ? {
            ...prev,
            days_per_week: nextDays.length,
            days: nextDays,
            days_config: nextDays,
          }
        : prev
    );
    setRoutineActiveDayIdx((prevIdx) => Math.max(0, Math.min(prevIdx, nextDays.length - 1)));
    setRoutineEditConfirmDeleteDayIdx(null);
  };

  const openRoutineInspector = (r) => {
    const cloned = {
      ...r,
      target_gender: normalizeRoutineTargetGender(r.target_gender ?? r.targetGender ?? r.gender ?? r.sexo),
      goal: normalizeRoutineGoalKey(r.goal ?? r.objetivo ?? 'general'),
      days: Array.isArray(r.days)
        ? r.days.map((d) => ({
            ...d,
            exercises: Array.isArray(d.exercises) ? d.exercises.map((ex) => ({ ...ex })) : [],
          }))
        : [],
    };
    const rawCoachId = String(r.coach_id || '').trim();
    const rawCoachName = String(r.coach_name || r.assigned_by_name || '').trim();
    const matchedCoach =
      (rawCoachId && coaches.find((c) => String(c.id || '').trim() === rawCoachId)) ||
      (rawCoachName &&
        coaches.find(
          (c) => String(c.name || '').trim().toLowerCase() === rawCoachName.toLowerCase()
        )) ||
      null;
    const isOfficialName = !rawCoachName || /^(oficial del gimnasio|admin|super admin)$/i.test(rawCoachName);
    const legacyName = !matchedCoach && !isOfficialName ? rawCoachName : '';
    setSelectedRoutine(r);
    setRoutineDraft({
      ...cloned,
      coach_id: matchedCoach ? String(matchedCoach.id) : legacyName ? '__legacy__' : '',
      coach_name: matchedCoach
        ? matchedCoach.name
        : legacyName
        ? legacyName
        : 'Oficial del Gimnasio',
    });
    setLegacyRoutineCoachName(legacyName);
    setRoutineActiveDayIdx(0);
    setRoutineCloneTargetId('');
    setRoutineCloneMemberQuery('');
    setRoutineExerciseSearch('');
    setRoutineEditWaMode('none');
    setRoutineEditWaText('');
    setRoutineEditWaActions({});
    setRoutineEditConfirmDeleteDayIdx(null);
    setConfirmDeleteRoutine(false);
  };

  const handleSaveEditedRoutineModal = async () => {
    if (!routineDraft || isSavingRoutineModal) return;
    setIsSavingRoutineModal(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const rawDraftCoachId = String(routineDraft.coach_id || '').trim();
      const matchedCoach =
        rawDraftCoachId && rawDraftCoachId !== '__legacy__'
          ? coaches.find((c) => String(c.id || '').trim() === rawDraftCoachId) || null
          : null;
      const nextCoachName = matchedCoach
        ? String(matchedCoach.name || 'Coach').trim()
        : rawDraftCoachId === '__legacy__' && legacyRoutineCoachName
        ? legacyRoutineCoachName
        : 'Oficial del Gimnasio';
      const nextCoachId = matchedCoach ? String(matchedCoach.id) : null;
      const updatedDays = (Array.isArray(routineDraft.days) ? routineDraft.days : []).map(
        (d, idx) => ({
          ...d,
          dayIndex: idx + 1,
          label: d.label || `Día ${idx + 1}`,
          focus: d.focus || d.label || `Día ${idx + 1}`,
        })
      );
      const res = await upsertMemberRoutineInCloud(
        {
          ...routineDraft,
          target_gender: normalizeRoutineTargetGender(
            routineDraft.target_gender ?? routineDraft.targetGender
          ),
          goal: normalizeRoutineGoalKey(routineDraft.goal ?? 'general'),
          days: updatedDays,
          days_config: updatedDays,
          days_per_week: Math.max(1, updatedDays.length || Number(routineDraft.days_per_week) || 1),
          coach_id: nextCoachId,
          coach_name: nextCoachName,
          assigned_by_name: nextCoachName,
          assigned_by_role:
            matchedCoach && String(matchedCoach.role_type || '').toLowerCase() !== 'admin'
              ? 'Coach'
              : 'Admin',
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
      if (routineCoachFilter !== 'all') {
        const rCoachId = String(r.coach_id || '').trim();
        const rCoachName = String(r.coach_name || r.assigned_by_name || '').trim().toLowerCase();
        if (routineCoachFilter === 'official') {
          if (rCoachId || (rCoachName && !/^(oficial del gimnasio|admin|super admin|sin coach)$/.test(rCoachName))) {
            return false;
          }
        } else {
          const hitCoach = coaches.find((c) => String(c.id) === routineCoachFilter);
          const matchById = rCoachId && rCoachId === routineCoachFilter;
          const matchByName =
            !rCoachId &&
            hitCoach &&
            rCoachName &&
            rCoachName === String(hitCoach.name || '').trim().toLowerCase();
          if (!matchById && !matchByName) return false;
        }
      }
      if (!q) return true;
      return `${r.title || ''} ${r.member_name || ''} ${r.coach_name || ''} ${r.methodology || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [routines, routineGymFilter, routineCoachFilter, routineSearch, coaches]);

  const templateRoutines = useMemo(
    () =>
      filteredRoutines.filter(
        (r) => r?.is_general === true || !String(r?.member_id || '').trim()
      ),
    [filteredRoutines]
  );

  const memberRoutines = useMemo(
    () =>
      filteredRoutines.filter(
        (r) => r?.is_general !== true && Boolean(String(r?.member_id || '').trim())
      ),
    [filteredRoutines]
  );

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
    if (isSavingGymForm) return;
    setIsSavingGymForm(true);
    setFeedback('');
    setErrorMsg('');
    try {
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
    } finally {
      setIsSavingGymForm(false);
    }
  };

  const handleGlobalRefresh = useCallback(async () => {
    setErrorMsg('');
    if (activeTab === 'wall') {
      await Promise.all([loadDashboard(), loadWallAdminData()]);
      return;
    }
    await loadDashboard();
  }, [activeTab, loadDashboard, loadWallAdminData]);

  const handleConfirmGymAction = async () => {
    if (!gymConfirmAction?.gym || isRunningGymConfirmAction) return;
    setIsRunningGymConfirmAction(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const targetGym = gymConfirmAction.gym;
      const payload =
        gymConfirmAction.type === 'extend30'
          ? {
              gymId: targetGym.id,
              vigenciaISO: gymConfirmAction.nextISO,
              status: 'active',
            }
          : {
              gymId: targetGym.id,
              status: gymConfirmAction.nextStatus,
            };
      const r = await updateGymStatusAndExpiryInCloud(payload);
      if (!r?.ok) {
        setErrorMsg(r?.message || 'No se pudo actualizar la sucursal.');
        return;
      }
      setFeedback(r.message);
      setGymConfirmAction(null);
      setGymMenuOpenId('');
      await loadDashboard();
    } finally {
      setIsRunningGymConfirmAction(false);
    }
  };

  const handleOpenNewSeasonModal = () => {
    setSeasonIdDraft('');
    setSeasonGymDraft(String(gyms?.[0]?.id || gyms?.[0]?.gym_id || 'default'));
    setSeasonLabelDraft(`T0${(roulettes?.length || 0) + 1}`);
    setSeasonTitleDraft('Temporada Black Horse');
    setSeasonPrizeDraft('Bote de Proteína + Mes Gratis');
    setSeasonDescDraft('');
    setSeasonImgDraft('');
    setSeasonDateDraft(formatUtcToMexicoInputDateTime(''));
    setSeasonMinStreakDraft(5);
    setSeasonStatusDraft('activa');
    setSeasonModalOpen(true);
  };

  const handleOpenEditSeasonModal = (roul) => {
    if (!roul) return;
    setSeasonIdDraft(roul.id || '');
    setSeasonGymDraft(roul.gym_id || 'default');
    setSeasonLabelDraft(roul.season_label || 'T01');
    setSeasonTitleDraft(roul.title || '');
    setSeasonPrizeDraft(roul.prize_name || '');
    setSeasonDescDraft(roul.prize_description || '');
    setSeasonImgDraft(roul.prize_image_url || '');
    setSeasonDateDraft(formatUtcToMexicoInputDateTime(roul.scheduled_at));
    setSeasonMinStreakDraft(Number(roul.min_streak_days) || 5);
    setSeasonStatusDraft(roul.status || 'activa');
    setSeasonModalOpen(true);
  };

  const handleSaveSeason = async (e) => {
    e.preventDefault();
    if (isSavingSeason) return;
    setIsSavingSeason(true);
    setFeedback('');
    setErrorMsg('');
    try {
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
      setSeasonModalOpen(false);
      await loadDashboard();
    } finally {
      setIsSavingSeason(false);
    }
  };

  const handleConfirmSeasonAction = async () => {
    if (!seasonConfirmAction?.roulette || isRunningSeasonAction) return;
    setIsRunningSeasonAction(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const roul = seasonConfirmAction.roulette;
      if (seasonConfirmAction.type === 'delete') {
        const res = await deleteSeasonRouletteSuperAdminInCloud(roul.id);
        if (!res?.ok) {
          setErrorMsg(res?.message || 'No se pudo eliminar temporada.');
          return;
        }
        setFeedback(res.message);
        setSeasonConfirmAction(null);
        await loadDashboard();
        return;
      }

      const gymId = String(roul.gym_id || 'default');
      const minDays = Math.max(1, Number(roul.min_streak_days) || 1);
      const lbRes = await fetchGymStreakLeaderboardFromCloud(gymId);
      const eligible = (lbRes?.rows || []).filter(
        (m) =>
          m?.exclude_from_streak_ranking !== true &&
          (Number(m?.streak ?? m?.rachaActual ?? 0) || 0) >= minDays
      );
      if (eligible.length > 0) {
        const closeRes = await closeSeasonAndCrownChampionInCloud({
          roulette: roul,
          top100Participants: eligible,
          rank1Member: eligible[0] || null,
          gymId,
          gymConfig: {},
        });
        if (!closeRes?.ok) {
          setErrorMsg(closeRes?.message || 'No se pudo finalizar temporada.');
          return;
        }
        setFeedback(closeRes.message || 'Temporada finalizada ✓');
      } else {
        const updRes = await upsertSeasonRouletteSuperAdminInCloud({
          ...roul,
          status: 'finalizada',
        });
        if (!updRes?.ok) {
          setErrorMsg(updRes?.message || 'No se pudo finalizar temporada.');
          return;
        }
        setFeedback('Temporada marcada como finalizada ✓');
      }
      setSeasonConfirmAction(null);
      await loadDashboard();
    } finally {
      setIsRunningSeasonAction(false);
    }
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
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#060608] text-zinc-100 pb-28 overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_80%_60%_at_50%_-15%,rgba(220,38,38,0.14),transparent_72%)]"
        />
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#08080B]/90 backdrop-blur-xl pt-[max(env(safe-area-inset-top),12px)]">
          <div className="max-w-5xl mx-auto px-4 pb-3 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-lg font-black tracking-tight text-white leading-none select-none shrink-0">
                J<span className="text-[#DC2626]">$</span>O
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-red-300 shrink-0">
                <ShieldCheck className="h-3 w-3 text-[#DC2626]" />
                SUPER ADMIN
              </span>
              <span className="text-xs font-medium text-zinc-400 truncate">
                {authorizedMember?.nombre || authorizedEmail}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleGlobalRefresh}
                disabled={isLoadingData || isLoadingWallAdmin}
                className="h-9 w-9 rounded-xl border border-white/[0.08] bg-zinc-900/80 text-zinc-200 hover:border-white/25 hover:text-white flex items-center justify-center cursor-pointer transition disabled:opacity-60"
                title="Recargar datos"
                aria-label="Recargar datos"
              >
                <RefreshCw
                  className={`h-4 w-4 ${
                    isLoadingData || isLoadingWallAdmin ? 'animate-spin text-[#DC2626]' : ''
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 h-9 rounded-xl border border-white/[0.08] bg-zinc-900/80 px-3 text-xs font-bold text-rose-300 hover:bg-rose-950/40 hover:border-rose-500/30 cursor-pointer transition"
              >
                <LogOut className="h-3.5 w-3.5" /> Salir
              </button>
            </div>
          </div>
        </header>

        <main className="relative z-10 max-w-5xl mx-auto px-4 pt-4 space-y-4">
          {feedback && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/40 px-4 py-2.5 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
              <span>{feedback}</span>
              <button
                type="button"
                onClick={() => setFeedback('')}
                className="text-emerald-300/70 hover:text-emerald-100 cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {errorMsg && (
            <div className="rounded-2xl border border-red-500/50 bg-red-950/45 px-4 py-2.5 text-xs font-bold text-red-200 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg('')}
                className="text-red-300/70 hover:text-red-100 cursor-pointer"
                aria-label="Cerrar error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
          {/* TAB 1: GIMNASIOS (PROVISIONING + CONTROL SAAS) */}
          {activeTab === 'gyms' && (
            <section className="space-y-4">
              {/* Cuadrícula ejecutiva 2x2 filtrable / navegable */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setGymsStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'))
                  }
                  className={`bh-glass-panel bh-specular-top rounded-2xl p-3.5 text-left transition cursor-pointer ${
                    gymsStatusFilter === 'active'
                      ? 'ring-1 ring-emerald-400/60 border-emerald-400/40'
                      : 'hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Gyms Activos
                    </span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  </div>
                  <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
                    {gymSubscriptionStats.activeCount}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {gyms.length} sucursal(es) en total
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUsersRoleFilter('members');
                    setActiveTab('users');
                  }}
                  className="bh-glass-panel bh-specular-top rounded-2xl p-3.5 text-left hover:border-white/20 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Socios Totales
                    </span>
                    <Users className="h-3.5 w-3.5 text-zinc-400" />
                  </div>
                  <div className="text-2xl font-black text-white font-mono tabular-nums mt-1">
                    {members.length}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Ver directorio →</div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setGymsStatusFilter((prev) => (prev === 'attention' ? 'all' : 'attention'))
                  }
                  className={`bh-glass-panel bh-specular-top rounded-2xl p-3.5 text-left transition cursor-pointer ${
                    gymsStatusFilter === 'attention'
                      ? 'ring-1 ring-amber-400/60 border-amber-400/40'
                      : 'hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        gymAttentionCount > 0 ? 'text-amber-300' : 'text-zinc-400'
                      }`}
                    >
                      Por Vencer / Vencidos
                    </span>
                    <AlertTriangle
                      className={`h-3.5 w-3.5 ${
                        gymAttentionCount > 0 ? 'text-amber-400' : 'text-zinc-500'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-2xl font-black font-mono tabular-nums mt-1 ${
                      gymAttentionCount > 0 ? 'text-amber-300' : 'text-white'
                    }`}
                  >
                    {gymAttentionCount}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {gymsStatusFilter === 'attention' ? 'Mostrando alertas' : 'Filtrar sucursales'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('support')}
                  className="bh-glass-panel bh-specular-top rounded-2xl p-3.5 text-left hover:border-white/20 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Tickets Abiertos
                    </span>
                    <LifeBuoy
                      className={`h-3.5 w-3.5 ${
                        openTicketsCount > 0 ? 'text-[#DC2626]' : 'text-emerald-400'
                      }`}
                    />
                  </div>
                  <div
                    className={`text-2xl font-black font-mono tabular-nums mt-1 ${
                      openTicketsCount > 0 ? 'text-[#DC2626]' : 'text-emerald-400'
                    }`}
                  >
                    {openTicketsCount}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">Ir a soporte →</div>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-black uppercase tracking-wider text-white">
                    Gimnasios y Sucursales
                  </h2>
                  {gymsStatusFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setGymsStatusFilter('all')}
                      className="rounded-full border border-white/15 bg-zinc-900 px-2.5 py-0.5 text-[10px] font-bold text-zinc-200 hover:text-white cursor-pointer"
                    >
                      Filtro activo · Ver todos ({gyms.length}) ×
                    </button>
                  )}
                </div>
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
                  <Plus className="h-3.5 w-3.5" /> Nueva sucursal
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
                    disabled={isSavingGymForm}
                    onClick={() => setShowGymForm(false)}
                    className="rounded-xl border border-zinc-700 px-3 py-2 text-xs font-bold text-zinc-300 cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGymForm}
                    className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingGymForm ? 'Guardando...' : 'Provisionar Gimnasio SaaS'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {visibleGyms.map((g) => {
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
                const lightClass =
                  isSusp || (daysUntilExp !== null && daysUntilExp < 0)
                    ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.75)]'
                    : daysUntilExp !== null && daysUntilExp <= 7
                    ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]'
                    : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]';
                const planLabel = String(g.plan || '').trim();
                const badgeText = isSusp
                  ? 'SUSPENDIDO'
                  : !expISO
                  ? /fundador/i.test(planLabel)
                    ? planLabel.toUpperCase()
                    : `${planLabel || 'PRO'} · Fundador`
                  : g.status === 'trial'
                  ? `TRIAL · ${planLabel || 'Prueba'}`
                  : planLabel || 'PRO';
                const gymCheckins = checkinsCountByGym.get(gid) || 0;
                const gymDamaged = damagedCountByGym.get(gid) || 0;
                const gymMembersCount = membersCountByGym.get(gid) || 0;
                const ownerWaUrl = buildWhatsAppUrl(
                  g.owner_phone,
                  `Hola ${g.owner_name || ''}, te escribimos de soporte Black Horse SaaS (${g.name || g.nombreGym || gid}).`
                );
                const nextExtendISO = (() => {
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
                  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
                })();
                const isMenuOpen = gymMenuOpenId === gid;

                return (
                  <div
                    key={g.id}
                    className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${lightClass}`} />
                          <span className="text-sm font-black text-white truncate">
                            {g.name || g.nombreGym}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-zinc-500">
                            {g.slug} · {g.city || g.ciudad || 'MX'}
                          </span>
                          {expISO && (
                            <span
                              className={
                                daysUntilExp !== null && daysUntilExp < 0
                                  ? 'text-rose-400 font-bold'
                                  : daysUntilExp !== null && daysUntilExp <= 7
                                  ? 'text-amber-300 font-bold'
                                  : 'text-zinc-300 font-medium'
                              }
                            >
                              · Vence {expISO} (
                              {daysUntilExp < 0
                                ? `hace ${Math.abs(daysUntilExp)}d`
                                : daysUntilExp === 0
                                ? 'HOY'
                                : `${daysUntilExp}d`}
                              )
                            </span>
                          )}
                        </div>
                        {(g.owner_name || g.owner_phone || resolveGymReceptionWhatsapp(g)) && (
                          <div className="text-[11px] text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                            {(g.owner_name || g.owner_phone) && (
                              <span>
                                Dueño:{' '}
                                <span className="text-zinc-200 font-semibold">
                                  {g.owner_name || 'Sin nombre'}
                                </span>
                              </span>
                            )}
                            {g.owner_phone && (
                              ownerWaUrl ? (
                                <a
                                  href={ownerWaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
                                  title="Escribir por WhatsApp al dueño"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  <span className="font-mono">{g.owner_phone}</span>
                                </a>
                              ) : (
                                <span className="font-mono text-zinc-300">{g.owner_phone}</span>
                              )
                            )}
                            {resolveGymReceptionWhatsapp(g) && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono text-zinc-300"
                                title="WhatsApp de Recepción / Barra"
                              >
                                Barra: {resolveGymReceptionWhatsapp(g)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide shrink-0 ${
                          isSusp
                            ? 'bg-red-950/80 text-red-300 border border-red-500/40'
                            : !expISO
                            ? 'bg-amber-500/15 text-amber-200 border border-amber-400/35'
                            : g.status === 'trial'
                            ? 'bg-amber-950/80 text-amber-300 border border-amber-500/40'
                            : 'bg-zinc-900/90 text-zinc-200 border border-white/10'
                        }`}
                      >
                        {badgeText}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="rounded-xl border border-white/[0.06] bg-zinc-950/75 py-2 px-2">
                        <div className="text-[10px] text-zinc-400">Socios</div>
                        <div className="font-mono tabular-nums font-black text-white">
                          {gymMembersCount}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-zinc-950/75 py-2 px-2">
                        <div className="text-[10px] text-zinc-400">Accesos hoy</div>
                        <div className="font-mono tabular-nums font-black text-emerald-400">
                          {gymCheckins}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-zinc-950/75 py-2 px-2">
                        <div className="text-[10px] text-zinc-400">Máquinas fallo</div>
                        <div
                          className={`font-mono tabular-nums font-black ${
                            gymDamaged > 0 ? 'text-amber-400' : 'text-zinc-300'
                          }`}
                        >
                          {gymDamaged}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {onEnterGymAsOwner && (
                        <button
                          type="button"
                          onClick={() => onEnterGymAsOwner(g)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-2 text-xs font-black text-white hover:bg-red-700 cursor-pointer transition"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Entrar como Dueño
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setGymMenuOpenId('');
                          setEditingGym(g);
                          setGymEditExpiry(expISO);
                          setGymEditPlan(g.plan || 'Pro Mensual');
                          setGymEditOwnerName(g.owner_name || '');
                          setGymEditOwnerPhone(g.owner_phone || '');
                          setGymEditReceptionWhatsapp(resolveGymReceptionWhatsapp(g));
                          setGymEditMascotEnabled(Boolean(g.mascot_enabled));
                          setGymEditMascotName(g.mascot_name || '');
                          setGymEditMascotAvatarUrl(g.mascot_avatar_url || '');
                          setGymEditMascotImgFailed(false);
                          setMascotEditFeedback('');
                          setMascotEditError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 cursor-pointer transition"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Editar
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setGymMenuOpenId('');
                          handleOpenGymPlansModal(g);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 cursor-pointer transition"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Planes
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setGymMenuOpenId('');
                          handleOpenGymProductsModal(g);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 cursor-pointer transition"
                      >
                        <Package className="h-3.5 w-3.5 text-emerald-400" /> Productos
                      </button>

                      <div className="relative ml-auto">
                        <button
                          type="button"
                          onClick={() => setGymMenuOpenId(isMenuOpen ? '' : gid)}
                          className="h-9 w-9 rounded-xl border border-white/[0.1] bg-zinc-900/90 text-zinc-300 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer transition"
                          aria-label={`Más acciones para ${g.name || g.nombreGym}`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                        {isMenuOpen && (
                          <div className="absolute right-0 bottom-full mb-1.5 z-20 w-52 rounded-2xl border border-white/15 bg-[#121216] p-1.5 shadow-2xl space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                setGymMenuOpenId('');
                                setGymConfirmAction({
                                  type: 'extend30',
                                  gym: g,
                                  expISO,
                                  nextISO: nextExtendISO,
                                });
                              }}
                              className="w-full text-left rounded-xl px-3 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-800 cursor-pointer flex items-center justify-between gap-2"
                            >
                              <span>+30 días (Renovar mes)</span>
                              <Calendar className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setGymMenuOpenId('');
                                setGymConfirmAction({
                                  type: 'toggle_status',
                                  gym: g,
                                  nextStatus: isSusp ? 'active' : 'suspended',
                                });
                              }}
                              className={`w-full text-left rounded-xl px-3 py-2 text-xs font-bold cursor-pointer flex items-center justify-between gap-2 ${
                                isSusp
                                  ? 'text-emerald-300 hover:bg-emerald-950/50'
                                  : 'text-rose-300 hover:bg-rose-950/50'
                              }`}
                            >
                              <span>{isSusp ? 'Reactivar sucursal' : 'Suspender sucursal'}</span>
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {visibleGyms.length === 0 && (
                <div className="bh-glass-panel rounded-2xl p-6 text-center text-xs text-zinc-400">
                  No hay sucursales que coincidan con este filtro.
                </div>
              )}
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
            if (usersRoleFilter === 'vip' && !isRealVipMember(u)) return false;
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
                    Usuarios y NIPs
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Mostrando <span className="font-mono tabular-nums text-zinc-200">{combinedUsers.length}</span> registro(s) ·{' '}
                    <span className={missingCount > 0 ? 'text-amber-300 font-bold' : 'text-emerald-300'}>
                      {missingCount} con alerta de contacto o NIP
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-2xl border border-white/[0.08] bg-[#101014] p-1 overflow-x-auto max-w-full [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                    {[
                      { id: 'all', label: 'Todos' },
                      { id: 'members', label: 'Socios' },
                      { id: 'coaches', label: 'Coaches' },
                      { id: 'vip', label: 'VIP' },
                    ].map((pill) => {
                      const active = usersRoleFilter === pill.id;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          onClick={() => setUsersRoleFilter(pill.id)}
                          className={`rounded-xl px-3 py-1.5 text-[11px] font-black whitespace-nowrap transition cursor-pointer ${
                            active
                              ? 'bg-[#DC2626] text-white shadow-sm'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>

                  <select
                    value={usersGymFilter}
                    onChange={(e) => setUsersGymFilter(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="flex-1 min-w-[160px] rounded-xl border border-white/[0.08] bg-[#101014] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <option value="all">Todos los gimnasios</option>
                    {gyms.map((g) => (
                      <option key={`usr-gym-${g.id}`} value={g.id}>
                        {g.name || g.nombreGym || g.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={usersSearch}
                    onChange={(e) => setUsersSearch(e.target.value)}
                    placeholder="Buscar por nombre, teléfono o NIP..."
                    className="w-full rounded-xl border border-white/[0.08] bg-[#101014] pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {combinedUsers.slice(0, 120).map((u) => {
                  const userWaUrl = buildWhatsAppUrl(
                    u.phone,
                    `Hola ${u.name || ''}, te contactamos de ${gymNameById.get(u.gym_id) || 'Black Horse'}.`
                  );
                  const showVipBadge = isRealVipMember(u);
                  return (
                  <div
                    key={`${u.targetType}-${u.id}`}
                    className={`bh-glass-panel bh-specular-top rounded-2xl p-3.5 space-y-3 ${
                      u.missingPhone || u.missingPin ? 'border-amber-500/40' : ''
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
                              className="h-12 w-12 rounded-full object-cover border border-white/15"
                            />
                            <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-zinc-900 border border-white/15 flex items-center justify-center text-zinc-200 shadow">
                              <ZoomIn className="h-2.5 w-2.5" />
                            </span>
                          </>
                        ) : (
                          <span className="h-12 w-12 rounded-full border border-white/15 bg-zinc-900 text-zinc-200 font-black text-base flex items-center justify-center">
                            {String(u.name || '?').slice(0, 1).toUpperCase()}
                          </span>
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <button
                          type="button"
                          onClick={() => openUserDetailModal(u)}
                          className="w-full text-left space-y-0.5 cursor-pointer group"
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
                            {showVipBadge && (
                              <span className="rounded bg-amber-500/15 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                ✨ VIP
                              </span>
                            )}
                            <span className="text-sm font-black text-white break-words leading-snug group-hover:text-red-300 transition">
                              {u.name}
                            </span>
                          </div>

                          <div className="text-[11px] text-zinc-400 truncate">
                            {gymNameById.get(u.gym_id) || u.gym_id}
                            {u.plan ? ` · ${u.plan}` : ''}
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-0.5">
                          {userWaUrl ? (
                            <a
                              href={userWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300 hover:bg-emerald-500/20 transition"
                              title="Abrir chat en WhatsApp"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>{u.phone}</span>
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono text-zinc-400">
                              <Phone className="h-3 w-3 text-zinc-500" />
                              {u.phone || '—'}
                            </span>
                          )}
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
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => openUserDetailModal(u)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:border-white/30 cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900/90 px-3 py-1.5 text-xs font-bold text-white hover:border-[#DC2626] cursor-pointer"
                      >
                        <Pencil className="h-3 w-3 text-[#DC2626]" />
                        Editar Tel / NIP
                      </button>

                      {u.targetType === 'member' && (
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg('');
                            setFeedback('');
                            setGiftTargetUser(u);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                        >
                          <Gift className="h-3.5 w-3.5 text-amber-300" />
                          Enviar regalo
                        </button>
                      )}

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
                            title="Eliminar coach"
                          >
                            <Trash2 className="h-3 w-3" />
                            Eliminar
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* TAB 3: RUTINAS PRO (PLANTILLAS / DE SOCIOS / CATÁLOGO gym_exercises) */}
        {activeTab === 'routines' && (() => {
          const activeList =
            routinesSubTab === 'members' ? memberRoutines : templateRoutines;

          return (
            <section className="space-y-4">
              {/* Sub-pestañas con píldora animada */}
              <div className="grid grid-cols-3 rounded-2xl border border-white/[0.08] bg-[#101014] p-1 gap-1">
                {[
                  {
                    id: 'templates',
                    label: `Plantillas (${templateRoutines.length})`,
                  },
                  {
                    id: 'members',
                    label: `De Socios (${memberRoutines.length})`,
                  },
                  {
                    id: 'catalog',
                    label: `Catálogo (${exercises.length})`,
                  },
                ].map((sub) => {
                  const isSubActive = routinesSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setRoutinesSubTab(sub.id)}
                      className={`relative rounded-xl py-2 px-2 text-[11px] sm:text-xs font-black transition-colors cursor-pointer truncate ${
                        isSubActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isSubActive && (
                        <motion.span
                          layoutId="sa-routines-subtab"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[#DC2626] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{sub.label}</span>
                    </button>
                  );
                })}
              </div>

              {routinesSubTab === 'catalog' ? (
                <div className="space-y-3">
                  {/* Cabecera y filtros del Catálogo */}
                  <div className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                          <Dumbbell className="h-4 w-4 text-[#DC2626]" /> Catálogo de Ejercicios
                        </h2>
                        <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                          {exercisesWithVideoCount} / {exercises.length} con media personalizada · Edita sin romper IDs
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenNewExerciseModal}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 px-3.5 py-2 text-xs font-black text-white cursor-pointer transition"
                      >
                        <Plus className="h-3.5 w-3.5" /> Nuevo ejercicio
                      </button>
                    </div>

                    {exerciseSizeWarning && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/45 px-3 py-2 text-[11px] font-semibold text-amber-200 flex items-center justify-between gap-2">
                        <span>⚠️ {exerciseSizeWarning}</span>
                        <button
                          type="button"
                          onClick={() => setExerciseSizeWarning('')}
                          className="text-amber-300 hover:text-white cursor-pointer shrink-0"
                          aria-label="Cerrar aviso de tamaño"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={exerciseVideoSearch}
                          onChange={(e) => setExerciseVideoSearch(e.target.value)}
                          placeholder="Buscar ejercicio, músculo o máquina..."
                          className="w-full rounded-xl border border-white/[0.08] bg-zinc-950 pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-[#DC2626] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-2">
                        <select
                          value={exerciseMuscleFilter}
                          onChange={(e) => setExerciseMuscleFilter(e.target.value)}
                          style={{ colorScheme: 'dark' }}
                          className="rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs font-semibold text-white"
                        >
                          <option value="all">Todos los músculos</option>
                          {catalogMuscleOptions.map((m) => (
                            <option key={`cat-m-${m}`} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>

                        <select
                          value={exerciseEquipmentFilter}
                          onChange={(e) => setExerciseEquipmentFilter(e.target.value)}
                          style={{ colorScheme: 'dark' }}
                          className="rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs font-semibold text-white"
                        >
                          <option value="all">Todos los equipos</option>
                          {catalogEquipmentOptions.map((eq) => (
                            <option key={`cat-eq-${eq}`} value={eq}>
                              {eq}
                            </option>
                          ))}
                        </select>

                        <div className="col-span-2 sm:col-span-1 flex items-center gap-1 rounded-xl border border-white/[0.08] bg-zinc-950 p-1">
                          {[
                            { id: 'all', label: 'Todos' },
                            { id: 'with_video', label: 'Con media' },
                            { id: 'no_video', label: 'Sin media' },
                          ].map((flt) => (
                            <button
                              key={flt.id}
                              type="button"
                              onClick={() => setExerciseVideoFilter(flt.id)}
                              className={`flex-1 sm:flex-none rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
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
                  </div>

                  {/* Lista del catálogo sin aplastar nombres */}
                  <div className="space-y-2.5">
                    {filteredExercisesForVideos.length === 0 ? (
                      <div className="bh-glass-panel rounded-2xl p-6 text-center text-xs text-zinc-400">
                        No hay ejercicios que coincidan con este filtro.
                      </div>
                    ) : (
                      filteredExercisesForVideos.map((ex) => {
                        const animUrl = String(ex.animation_url || '').trim();
                        const isVideo = /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(animUrl);
                        const isBusy = uploadingExerciseId === String(ex.id);

                        return (
                          <div
                            key={ex.id}
                            className="bh-glass-panel bh-specular-top rounded-2xl p-3.5 space-y-3"
                          >
                            <div className="flex items-start gap-3">
                              {animUrl ? (
                                <div className="h-14 w-14 rounded-xl border border-emerald-500/40 bg-black overflow-hidden shrink-0">
                                  {isVideo ? (
                                    <video
                                      src={animUrl}
                                      muted
                                      playsInline
                                      preload="metadata"
                                      className="h-full w-full object-contain bg-black"
                                    />
                                  ) : (
                                    <img
                                      src={animUrl}
                                      alt={ex.name}
                                      loading="lazy"
                                      className="h-full w-full object-contain"
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="h-14 w-14 rounded-xl border border-white/[0.08] bg-zinc-950 flex flex-col items-center justify-center text-center px-1 shrink-0">
                                  <Film className="h-3.5 w-3.5 text-zinc-600 mb-0.5" />
                                  <span className="text-[9px] font-bold uppercase text-zinc-500 leading-none">
                                    Sin media
                                  </span>
                                </div>
                              )}

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="text-sm font-black text-white leading-snug break-words">
                                  {ex.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 font-bold text-red-200">
                                    {ex.muscle_group || 'General'}
                                  </span>
                                  {ex.equipment_type && (
                                    <span className="rounded-full bg-zinc-900 border border-white/[0.08] px-2 py-0.5 font-semibold text-zinc-300">
                                      {ex.equipment_type}
                                    </span>
                                  )}
                                  {ex.machine_name && (
                                    <span className="rounded-full bg-zinc-900/70 border border-white/[0.06] px-2 py-0.5 font-medium text-zinc-400">
                                      {ex.machine_name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleOpenEditCatalogExercise(ex)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:border-white/30 cursor-pointer disabled:opacity-50"
                              >
                                <Pencil className="h-3.5 w-3.5 text-[#DC2626]" />
                                <span>Editar</span>
                              </button>

                              <label
                                className={`inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900 hover:border-[#DC2626] px-3 py-1.5 text-xs font-bold text-zinc-200 transition cursor-pointer ${
                                  isBusy ? 'opacity-50 pointer-events-none' : ''
                                }`}
                              >
                                <Upload className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                                <span>{isBusy ? 'Subiendo...' : 'Subir media'}</span>
                                <input
                                  type="file"
                                  accept="video/mp4,video/webm,video/quicktime,image/gif,image/webp"
                                  disabled={isBusy}
                                  className="hidden"
                                  onChange={(e) => {
                                    const picked = e.target.files?.[0];
                                    e.target.value = '';
                                    if (picked) void handleUploadExerciseAnimationFile(ex, picked);
                                  }}
                                />
                              </label>

                              {animUrl && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveExerciseAnimationUrl(ex, '')}
                                  title="Quitar media (conserva el ejercicio)"
                                  className="ml-auto inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-950/35 hover:bg-red-900/50 px-2.5 py-1.5 text-[11px] font-bold text-red-200 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>Quitar media</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Barra superior de Plantillas / De Socios */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-black uppercase tracking-wider text-white">
                        {routinesSubTab === 'templates'
                          ? 'Plantillas Base y Generales'
                          : 'Rutinas Asignadas a Socios'}
                      </h2>
                      <p className="text-[11px] text-zinc-400">
                        {routinesSubTab === 'templates'
                          ? 'Rutinas maestras reutilizables e importadas por sucursal'
                          : 'Inspecciona, edita o clona a Plantilla sin afectar progreso del socio'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenNewRoutineModal(
                          routinesSubTab === 'members' ? 'member' : 'template'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 px-3.5 py-2 text-xs font-black text-white shadow-lg shadow-red-950/40 cursor-pointer transition"
                    >
                      <Plus className="h-4 w-4" /> Nueva rutina
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={routineGymFilter}
                      onChange={(e) => setRoutineGymFilter(e.target.value)}
                      style={{ colorScheme: 'dark' }}
                      className="rounded-xl border border-white/[0.08] bg-[#101014] px-3 py-2 text-xs sm:text-sm text-white"
                    >
                      <option value="all">Todas las sucursales</option>
                      {gyms.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name || g.nombreGym || g.id}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filtrar rutinas por coach"
                      value={routineCoachFilter}
                      onChange={(e) => setRoutineCoachFilter(e.target.value)}
                      style={{ colorScheme: 'dark' }}
                      className="rounded-xl border border-white/[0.08] bg-[#101014] px-3 py-2 text-xs sm:text-sm text-white"
                    >
                      <option value="all">Todos los coaches</option>
                      <option value="official">Oficial del Gimnasio</option>
                      {coaches
                        .filter((c) => {
                          if (!c) return false;
                          const act = c.active !== undefined ? Boolean(c.active) : c.is_active !== false;
                          if (!act) return false;
                          if (routineGymFilter !== 'all') {
                            return String(c.gym_id || 'default') === routineGymFilter;
                          }
                          return true;
                        })
                        .map((c) => (
                          <option key={`sa-flt-coach-${c.id}`} value={String(c.id)}>
                            Coach: {c.name}
                          </option>
                        ))}
                    </select>
                    <div className="relative">
                      <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={routineSearch}
                        onChange={(e) => setRoutineSearch(e.target.value)}
                        placeholder={
                          routinesSubTab === 'templates'
                            ? 'Buscar plantilla o coach...'
                            : 'Buscar por socio, coach o título...'
                        }
                        className="w-full rounded-xl border border-white/[0.08] bg-[#101014] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {activeList.map((r) => {
                      const cleanTitle = cleanRoutineDisplayTitle(
                        r.title || 'Rutina Black Horse'
                      );
                      const nonEmptyDays = (Array.isArray(r.days) ? r.days : []).filter(
                        (d) => Array.isArray(d?.exercises) && d.exercises.length > 0
                      );
                      const totalExercises = nonEmptyDays.reduce(
                        (acc, d) => acc + (d.exercises?.length || 0),
                        0
                      );
                      const dayCount =
                        nonEmptyDays.length || Number(r.days_per_week) || 0;
                      const isTpl =
                        r.is_general === true || !String(r.member_id || '').trim();

                      return (
                        <div
                          key={r.id}
                          className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                    isTpl
                                      ? 'border border-amber-400/40 bg-amber-500/15 text-amber-200'
                                      : 'border border-red-500/35 bg-red-500/15 text-red-200'
                                  }`}
                                >
                                  {isTpl ? 'Plantilla' : r.member_name || r.member_id}
                                </span>
                                <span className="rounded-full border border-white/[0.08] bg-zinc-950 px-2 py-0.5 text-[10px] font-mono text-zinc-400">
                                  {gymNameById.get(r.gym_id) || r.gym_id}
                                </span>
                                {isTpl && (
                                  <>
                                    <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                                      {getRoutineTargetGenderLabel(r.target_gender)}
                                    </span>
                                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                                      {getRoutineGoalLabel(r.goal)}
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="text-sm font-black text-white break-words leading-snug">
                                {cleanTitle}
                              </div>
                              <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-2">
                                <span>Coach: {r.coach_name || 'Sin coach'}</span>
                                <span className="font-mono text-zinc-300 font-bold">
                                  · {dayCount} {dayCount === 1 ? 'día' : 'días'} · {totalExercises} ejercicios
                                </span>
                              </div>
                            </div>
                          </div>

                          {nonEmptyDays.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {nonEmptyDays.map((d, dIdx) => (
                                <span
                                  key={dIdx}
                                  className="rounded-lg border border-white/[0.07] bg-zinc-950/80 px-2 py-0.5 text-[10px] font-bold text-zinc-300"
                                >
                                  {d.label || `Día ${dIdx + 1}`}: {d.exercises.length} ej.
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                            <button
                              type="button"
                              onClick={() => openRoutineInspector(r)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:border-white/30 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5 text-[#DC2626]" />
                              Ver / Editar
                            </button>

                            {!isTpl && (
                              <button
                                type="button"
                                onClick={() => handleCloneToGeneralTemplate(r)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                Clonar a Plantilla
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setRoutineCardDeleteTarget(r)}
                              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/35 bg-rose-950/35 px-2.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {activeList.length === 0 && (
                      <div className="bh-glass-panel rounded-2xl p-8 text-center space-y-3">
                        <Dumbbell className="h-6 w-6 text-zinc-600 mx-auto" />
                        <p className="text-xs font-bold text-zinc-300">
                          {routinesSubTab === 'templates'
                            ? 'No hay plantillas registradas para este filtro.'
                            : 'No hay rutinas de socios registradas para este filtro.'}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenNewRoutineModal(
                              routinesSubTab === 'members' ? 'member' : 'template'
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> Crear o pegar desde WhatsApp
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          );
        })()}

          {/* TAB 4: SOPORTE, MÁQUINAS DAÑADAS Y CATÁLOGO gym_exercises */}
          {activeTab === 'support' && (() => {
            const ticketMatchesFilter = (t, filterKey) => {
              const st = String(t?.status || 'Abierto');
              if (filterKey === 'Todos') return true;
              if (filterKey === 'Abiertos') return st === 'Abierto';
              if (filterKey === 'En proceso') return st === 'En proceso';
              if (filterKey === 'Resueltos') return st === 'Atendido' || st === 'Resuelto';
              return true;
            };
            const filterOptions = [
              { id: 'Todos', label: 'Todos', count: tickets.length },
              {
                id: 'Abiertos',
                label: 'Abiertos',
                count: tickets.filter((t) => ticketMatchesFilter(t, 'Abiertos')).length,
              },
              {
                id: 'En proceso',
                label: 'En proceso',
                count: tickets.filter((t) => ticketMatchesFilter(t, 'En proceso')).length,
              },
              {
                id: 'Resueltos',
                label: 'Resueltos',
                count: tickets.filter((t) => ticketMatchesFilter(t, 'Resueltos')).length,
              },
            ];
            const filteredTickets = tickets.filter((t) =>
              ticketMatchesFilter(t, ticketStatusFilter)
            );

            return (
              <section className="space-y-4">
                <div className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                        <LifeBuoy className="h-4 w-4 text-[#DC2626]" /> Soporte y Reportes
                      </h2>
                      {openTicketsCount > 0 && (
                        <span className="rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-black text-white tabular-nums">
                          {openTicketsCount} {openTicketsCount === 1 ? 'abierto' : 'abiertos'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Filtros en 1 sola fila deslizable horizontalmente con contadores */}
                  <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                    {filterOptions.map((opt) => {
                      const active = ticketStatusFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTicketStatusFilter(opt.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black whitespace-nowrap shrink-0 cursor-pointer transition ${
                            active
                              ? 'bg-[#DC2626] text-white shadow-sm'
                              : 'bg-zinc-900/90 text-zinc-400 border border-white/[0.08] hover:text-white'
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                              active ? 'bg-black/25 text-white' : 'bg-zinc-800 text-zinc-300'
                            }`}
                          >
                            {opt.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5">
                    {filteredTickets.map((t) => {
                      const stVal = ticketStatusDrafts[t.id] || t.status || 'Abierto';
                      const isSolved = stVal === 'Atendido' || stVal === 'Resuelto';
                      const replyVal = ticketReplyDrafts[t.id] ?? t.admin_reply ?? '';
                      const rawDesc = String(t.description || t.message || '').trim();
                      const metaMatch = rawDesc.match(/^\[([^\]]+)\]\s*\n?([\s\S]*)$/);
                      const metaStr = metaMatch ? metaMatch[1] : '';
                      const bodyDesc = metaMatch ? metaMatch[2].trim() : rawDesc;
                      const metaPairs = metaStr
                        ? metaStr.split('|').map((s) => s.trim()).filter(Boolean)
                        : [];
                      const ticketTime = formatMexicoDateTimeWithRelative(t.created_at);
                      const ticketPhone = extractTicketPhone(t, gyms);
                      const ticketWaUrl = buildWhatsAppUrl(
                        ticketPhone,
                        `Hola, te respondemos sobre tu reporte "${t.title || 'Soporte'}" en ${
                          t.gym_name || gymNameById.get(t.gym_id) || 'Black Horse'
                        }.`
                      );
                      return (
                        <div
                          key={t.id}
                          className={`rounded-2xl border p-3.5 space-y-2.5 ${
                            isSolved
                              ? 'border-white/[0.07] bg-zinc-950/75'
                              : 'border-[#DC2626]/40 bg-[#150E10]/90'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase shrink-0 ${
                                  isSolved
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : stVal === 'En proceso'
                                    ? 'bg-amber-500/15 text-amber-200 border border-amber-500/35'
                                    : 'bg-[#DC2626] text-white'
                                }`}
                              >
                                {stVal === 'Abierto' ? 'Abierto' : stVal}
                              </span>
                              <div className="text-xs font-black text-white break-words">
                                {t.title}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {ticketWaUrl && (
                                <a
                                  href={ticketWaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
                                  title={`WhatsApp ${ticketPhone}`}
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              <span className="rounded-full bg-zinc-900 border border-white/[0.06] px-2.5 py-0.5 text-[10px] font-mono text-zinc-300">
                                {t.gym_name || gymNameById.get(t.gym_id) || t.gym_id}
                                {ticketTime.exact ? ` · ${ticketTime.relative || ticketTime.exact}` : ''}
                              </span>
                            </div>
                          </div>

                          {metaPairs.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {metaPairs.map((item, mIdx) => (
                                <span
                                  key={`${t.id}-m-${mIdx}`}
                                  className="rounded-lg border border-white/[0.07] bg-zinc-900/90 px-2 py-0.5 text-[10px] font-semibold text-zinc-300"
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
                              style={{ colorScheme: 'dark' }}
                              className="rounded-xl border border-white/[0.1] bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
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
                              className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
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
                                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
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
                                className="rounded-xl bg-[#DC2626] px-3 py-1.5 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
                              >
                                Guardar
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {filteredTickets.length === 0 && (
                      <div className="rounded-2xl border border-white/[0.06] bg-zinc-950/60 p-8 text-center space-y-1.5">
                        <LifeBuoy className="h-6 w-6 text-zinc-600 mx-auto" />
                        <p className="text-xs font-bold text-zinc-300">
                          {tickets.length === 0
                            ? 'Sin reportes de soporte por ahora'
                            : `No hay tickets en "${ticketStatusFilter}"`}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          Los reportes nuevos de recepción y socios aparecerán aquí en tiempo real.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })()}

          {/* TAB: MURO (PATROCINADOS + MODERACIÓN DE ANÓNIMOS) */}
          {activeTab === 'wall' && (() => {
            const hasDefaultInGyms = gyms.some(
              (g) => String(g.id || g.gym_id) === 'default'
            );
            const sortedSponsoredPosts = [...sponsoredPosts].sort((a, b) => {
              const aActive = a?.active !== false ? 1 : 0;
              const bActive = b?.active !== false ? 1 : 0;
              if (aActive !== bActive) return bActive - aActive;
              return String(b?.created_at || '').localeCompare(String(a?.created_at || ''));
            });
            const moderationPostMap = new Map();
            moderationPosts.forEach((p) => {
              if (p?.id) moderationPostMap.set(String(p.id), p);
            });
            const modQuery = String(moderationSearch || '').trim().toLowerCase();
            const moderationItems = [
              ...(moderationKindFilter === 'comments'
                ? []
                : moderationPosts.map((p) => ({ ...p, _modKind: 'post' }))),
              ...(moderationKindFilter === 'posts'
                ? []
                : moderationComments.map((c) => ({ ...c, _modKind: 'comment' }))),
            ]
              .filter((it) => moderationKindFilter !== 'anonymous' || it.is_anonymous)
              .filter((it) => {
                if (!modQuery) return true;
                const gName = gymNameById.get(it.gym_id) || it.gym_id || '';
                const hay = `${it.real_author_name || ''} ${it.content || ''} ${gName}`.toLowerCase();
                return hay.includes(modQuery);
              })
              .sort((a, b) =>
                String(b.created_at || '').localeCompare(String(a.created_at || ''))
              );
            const visibleModKeys = moderationItems.map((it) => `${it._modKind}:${it.id}`);
            const allVisibleSelected =
              visibleModKeys.length > 0 &&
              visibleModKeys.every((k) => moderationSelectedKeys.includes(k));

            return (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-2xl border border-white/[0.08] bg-[#101014] p-1">
                    <button
                      type="button"
                      onClick={() => setWallSubTab('sponsored')}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-black cursor-pointer transition ${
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
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-black cursor-pointer transition ${
                        wallSubTab === 'moderation'
                          ? 'bg-[#DC2626] text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Moderación ({moderationPosts.length + moderationComments.length})
                    </button>
                  </div>

                  {wallSubTab === 'sponsored' && (
                    <button
                      type="button"
                      onClick={() => {
                        resetSponsoredForm();
                        setSponsoredModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 px-3.5 py-2 text-xs font-black text-white cursor-pointer transition"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nuevo anuncio
                    </button>
                  )}
                </div>

                {wallSubTab === 'sponsored' && (
                  <div className="space-y-2.5">
                    {sortedSponsoredPosts.map((ad) => {
                      const scopeLabel =
                        Array.isArray(ad.target_gym_ids) && ad.target_gym_ids.length > 0
                          ? ad.target_gym_ids
                              .map((id) => gymNameById.get(id) || id)
                              .join(', ')
                          : 'Todos los gyms';
                      return (
                        <div
                          key={ad.id}
                          className="bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              {ad.image_url ? (
                                <img
                                  src={ad.image_url}
                                  alt={ad.title}
                                  className="h-14 w-14 rounded-xl object-cover border border-white/15 shrink-0 bg-black"
                                />
                              ) : (
                                <div className="h-14 w-14 rounded-xl border border-white/10 bg-zinc-900 flex items-center justify-center shrink-0">
                                  <Megaphone className="h-5 w-5 text-zinc-500" />
                                </div>
                              )}
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                      ad.active !== false
                                        ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                        : 'bg-zinc-800 border border-zinc-700 text-zinc-400'
                                    }`}
                                  >
                                    {ad.active !== false ? 'Activo' : 'Pausado'}
                                  </span>
                                  <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono tabular-nums text-[10px] font-bold text-amber-200">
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
                                  <p className="text-xs text-zinc-300 line-clamp-2">
                                    {ad.description}
                                  </p>
                                )}
                                {(ad.starts_at || ad.ends_at) && (
                                  <div className="text-[10px] font-mono text-zinc-400">
                                    Vigencia: {ad.starts_at ? String(ad.starts_at).slice(0, 10) : 'Sin inicio'} →{' '}
                                    {ad.ends_at ? String(ad.ends_at).slice(0, 10) : 'Sin fin'}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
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
                                setSponsoredStartsAtDraft(
                                  ad.starts_at ? String(ad.starts_at).slice(0, 10) : ''
                                );
                                setSponsoredEndsAtDraft(
                                  ad.ends_at ? String(ad.ends_at).slice(0, 10) : ''
                                );
                                setSponsoredActiveDraft(ad.active !== false);
                                setSponsoredModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleSponsoredActive(ad)}
                              className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
                            >
                              <span>{ad.active !== false ? 'Pausar' : 'Activar'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSponsoredPost(ad)}
                              className="ml-auto inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {sortedSponsoredPosts.length === 0 && !isLoadingWallAdmin && (
                      <div className="bh-glass-panel rounded-2xl p-8 text-center space-y-3">
                        <Megaphone className="h-6 w-6 text-zinc-500 mx-auto" />
                        <p className="text-xs font-bold text-zinc-300">
                          Aún no hay anuncios patrocinados activos.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            resetSponsoredForm();
                            setSponsoredModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> Crear anuncio global
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {wallSubTab === 'moderation' && (
                  <div className="space-y-3">
                    <div className="bh-glass-panel rounded-2xl p-3 space-y-2.5">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={moderationSearch}
                          onChange={(e) => setModerationSearch(e.target.value)}
                          placeholder="Buscar autor, contenido o sucursal..."
                          className="w-full rounded-xl border border-white/[0.08] bg-zinc-950 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={moderationGymFilter}
                          onChange={(e) => setModerationGymFilter(e.target.value)}
                          style={{ colorScheme: 'dark' }}
                          className="w-full rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
                        >
                          <option value="all">Todos los gimnasios</option>
                          {!hasDefaultInGyms && (
                            <option value="default">
                              {gymNameById.get('default') || 'Black Horse Principal'}
                            </option>
                          )}
                          {gyms.map((g) => (
                            <option key={`mod-gym-${g.id}`} value={g.id}>
                              {g.name || g.nombreGym || g.id}
                            </option>
                          ))}
                        </select>

                        <select
                          value={moderationKindFilter}
                          onChange={(e) => setModerationKindFilter(e.target.value)}
                          style={{ colorScheme: 'dark' }}
                          className="w-full rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs font-bold text-white"
                        >
                          <option value="all">Todo (Posts y Comentarios)</option>
                          <option value="anonymous">Solo Anónimos 🥷 (ver identidad real)</option>
                          <option value="posts">Solo Publicaciones</option>
                          <option value="comments">Solo Comentarios</option>
                        </select>
                      </div>

                      {moderationItems.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => {
                              if (allVisibleSelected) {
                                setModerationSelectedKeys((prev) =>
                                  prev.filter((k) => !visibleModKeys.includes(k))
                                );
                              } else {
                                setModerationSelectedKeys((prev) =>
                                  Array.from(new Set([...prev, ...visibleModKeys]))
                                );
                              }
                            }}
                            className="text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
                          >
                            {allVisibleSelected
                              ? 'Deseleccionar visibles'
                              : `Seleccionar visibles (${visibleModKeys.length})`}
                          </button>

                          {moderationSelectedKeys.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setModerationConfirmBulkDelete(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 px-3 py-1.5 text-[11px] font-black text-white cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Eliminar seleccionados ({moderationSelectedKeys.length})
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {moderationItems.length === 0 ? (
                      <div className="bh-glass-panel rounded-2xl p-6 text-center text-xs text-zinc-400">
                        {isLoadingWallAdmin
                          ? 'Cargando actividad del Muro...'
                          : 'Sin publicaciones o comentarios para este filtro.'}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {moderationItems.map((item) => {
                          const isComment = item._modKind === 'comment';
                          const modKey = `${item._modKind}:${item.id}`;
                          const isSelected = moderationSelectedKeys.includes(modKey);
                          const gymLabel = gymNameById.get(item.gym_id) || item.gym_id || 'default';
                          const modTime = formatMexicoDateTimeWithRelative(item.created_at);
                          const parentPost = isComment
                            ? moderationPostMap.get(String(item.post_id || ''))
                            : null;
                          const parentSnippet = parentPost?.content
                            ? String(parentPost.content).trim().slice(0, 90)
                            : item.parent_content
                            ? String(item.parent_content).trim().slice(0, 90)
                            : '';

                          return (
                            <div
                              key={`mod-${modKey}`}
                              className={`bh-glass-panel rounded-2xl p-3.5 space-y-2 transition ${
                                isSelected ? 'border-red-500/55 bg-red-950/15' : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() =>
                                      setModerationSelectedKeys((prev) =>
                                        prev.includes(modKey)
                                          ? prev.filter((k) => k !== modKey)
                                          : [...prev, modKey]
                                      )
                                    }
                                    aria-label="Seleccionar para eliminación masiva"
                                    className="mt-1 h-4 w-4 rounded accent-[#DC2626] shrink-0 cursor-pointer"
                                  />
                                  <div className="space-y-1 min-w-0">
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
                                      <span className="rounded-full border border-white/[0.08] bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-zinc-400">
                                        {gymLabel}
                                      </span>
                                    </div>
                                    {modTime.exact && (
                                      <div className="text-[10px] font-mono text-zinc-400">
                                        {modTime.exact} · {modTime.relative}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteModerationItem(
                                      isComment ? 'comment' : 'post',
                                      item
                                    )
                                  }
                                  className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 px-2.5 py-1 text-[11px] font-black text-red-200 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>Eliminar</span>
                                </button>
                              </div>

                              {isComment && (
                                <div className="rounded-xl border border-white/[0.06] bg-zinc-950/70 px-3 py-1.5 text-[11px] text-zinc-400">
                                  En respuesta a:{' '}
                                  <span className="text-zinc-200 italic">
                                    {parentSnippet
                                      ? `"${parentSnippet}${parentSnippet.length >= 90 ? '…' : ''}"`
                                      : parentPost?.real_author_name
                                      ? `publicación de ${parentPost.real_author_name}`
                                      : 'publicación del muro'}
                                  </span>
                                </div>
                              )}

                              {item.content && (
                                <p className="text-xs text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
                                  {item.content}
                                </p>
                              )}
                              {item.photo_url && (
                                <img
                                  src={item.photo_url}
                                  alt="Foto moderación"
                                  className="max-h-40 rounded-xl border border-white/10 object-cover"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })()}

          {/* TAB 5: TEMPORADAS / PREMIOS (streak_roulettes) */}
          {activeTab === 'seasons' && (() => {
            const sortedRoulettes = [...roulettes].sort((a, b) => {
              const aAct = a?.status === 'activa' ? 2 : a?.status === 'programada' ? 1 : 0;
              const bAct = b?.status === 'activa' ? 2 : b?.status === 'programada' ? 1 : 0;
              if (aAct !== bAct) return bAct - aAct;
              return String(b?.created_at || '').localeCompare(String(a?.created_at || ''));
            });
            return (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-wider text-white">
                      Temporadas y Premios
                    </h2>
                    <p className="text-[11px] text-zinc-400">
                      {roulettes.length} temporada(s) guardada(s) en la nube
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenNewSeasonModal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 px-3.5 py-2 text-xs font-black text-white cursor-pointer transition"
                  >
                    <Plus className="h-3.5 w-3.5" /> Nueva temporada
                  </button>
                </div>

                <div className="space-y-2.5">
                  {sortedRoulettes.map((roul) => {
                    const isActive = roul.status === 'activa';
                    const isScheduled = roul.status === 'programada';
                    const isFinalized = roul.status === 'finalizada';
                    const gymLabel = gymNameById.get(roul.gym_id) || roul.gym_id || 'Black Horse';
                    const closeTime = formatMexicoDateTimeWithRelative(roul.scheduled_at);

                    return (
                      <div
                        key={roul.id}
                        className={`bh-glass-panel bh-specular-top rounded-2xl p-4 space-y-3 ${
                          isActive
                            ? 'border-amber-400/50 bg-gradient-to-br from-[#1C160D]/90 via-[#111216] to-[#0A0B0E]'
                            : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {roul.prize_image_url ? (
                            <img
                              src={roul.prize_image_url}
                              alt={roul.prize_name || 'Premio'}
                              className="h-14 w-14 rounded-xl object-cover border border-white/15 shrink-0 bg-black"
                            />
                          ) : (
                            <span className="h-14 w-14 rounded-xl border border-amber-500/25 bg-amber-500/10 flex items-center justify-center shrink-0">
                              <Trophy className="h-6 w-6 text-amber-400" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase border ${
                                  isActive
                                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                    : isScheduled
                                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                                }`}
                              >
                                {isActive ? 'ACTIVA' : isScheduled ? 'PROGRAMADA' : 'FINALIZADA'}
                              </span>
                              <span className="font-mono text-[10px] font-bold text-amber-300">
                                {roul.season_label || 'T01'} · {gymLabel}
                              </span>
                            </div>
                            <div className="text-sm font-black text-white break-words leading-snug">
                              {roul.title || roul.prize_name}
                            </div>
                            <div className="text-xs font-semibold text-amber-200 break-words">
                              🎁 {roul.prize_name || 'Sin premio'}
                            </div>
                            <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap gap-x-2">
                              <span>
                                Cierre: {closeTime.exact || String(roul.scheduled_at || '').slice(0, 16).replace('T', ' ')}
                              </span>
                              {roul.min_streak_days ? (
                                <span>· Mín. {roul.min_streak_days}d racha</span>
                              ) : null}
                              {roul.winner_name ? (
                                <span className="text-emerald-300 font-bold">
                                  · Ganador: {roul.winner_name}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => handleOpenEditSeasonModal(roul)}
                            className="inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:border-white/30 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Editar
                          </button>

                          {!isFinalized && (
                            <button
                              type="button"
                              onClick={() =>
                                setSeasonConfirmAction({ type: 'finalize', roulette: roul })
                              }
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                            >
                              <Trophy className="h-3.5 w-3.5" /> Finalizar
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setSeasonConfirmAction({ type: 'delete', roulette: roul })
                            }
                            className="ml-auto inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {sortedRoulettes.length === 0 && (
                    <div className="bh-glass-panel rounded-2xl p-8 text-center space-y-3">
                      <Trophy className="h-6 w-6 text-amber-400/70 mx-auto" />
                      <p className="text-xs font-bold text-zinc-300">
                        Aún no hay temporadas creadas en la nube.
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenNewSeasonModal}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Crear primera temporada
                      </button>
                    </div>
                  )}
                </div>
              </section>
            );
          })()}
            </motion.div>
          </AnimatePresence>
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
                  <select
                    aria-label="Coach asignado a la rutina"
                    value={String(routineDraft.coach_id || '')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__legacy__' && legacyRoutineCoachName) {
                        setRoutineDraft((p) => ({
                          ...p,
                          coach_id: '__legacy__',
                          coach_name: legacyRoutineCoachName,
                          assigned_by_name: legacyRoutineCoachName,
                        }));
                        return;
                      }
                      if (!val) {
                        setRoutineDraft((p) => ({
                          ...p,
                          coach_id: '',
                          coach_name: 'Oficial del Gimnasio',
                          assigned_by_name: 'Oficial del Gimnasio',
                        }));
                        return;
                      }
                      const chosen = coaches.find((c) => String(c.id) === String(val));
                      if (chosen) {
                        setRoutineDraft((p) => ({
                          ...p,
                          coach_id: String(chosen.id),
                          coach_name: chosen.name,
                          assigned_by_name: chosen.name,
                        }));
                      }
                    }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Oficial del Gimnasio</option>
                    {coaches
                      .filter(
                        (c) =>
                          c &&
                          (c.active !== undefined ? Boolean(c.active) : c.is_active !== false)
                      )
                      .sort((a, b) => {
                        const aSame = String(a.gym_id) === String(routineDraft.gym_id) ? 0 : 1;
                        const bSame = String(b.gym_id) === String(routineDraft.gym_id) ? 0 : 1;
                        return aSame - bSame;
                      })
                      .map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name} · {gymNameById.get(c.gym_id) || c.gym_id}
                        </option>
                      ))}
                    {legacyRoutineCoachName && (
                      <option value="__legacy__">
                        Anterior: {legacyRoutineCoachName}
                      </option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                    Dirigido a (target_gender)
                  </label>
                  <select
                    value={normalizeRoutineTargetGender(routineDraft.target_gender)}
                    onChange={(e) =>
                      setRoutineDraft((p) => (p ? { ...p, target_gender: e.target.value } : p))
                    }
                    style={{ colorScheme: 'dark' }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    {ROUTINE_TARGET_GENDER_OPTIONS.map((opt) => (
                      <option key={`sa-ed-tg-${opt.value}`} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                    Objetivo (goal)
                  </label>
                  <select
                    value={normalizeRoutineGoalKey(routineDraft.goal)}
                    onChange={(e) =>
                      setRoutineDraft((p) => (p ? { ...p, goal: e.target.value } : p))
                    }
                    style={{ colorScheme: 'dark' }}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    {ROUTINE_GOAL_OPTIONS.map((opt) => (
                      <option key={`sa-ed-gl-${opt.value}`} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Días de la rutina + Herramientas Pro de WhatsApp y edición de días */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                    Días de la rutina ({Array.isArray(routineDraft.days) ? routineDraft.days.length : 0}/7)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRoutineEditWaText('');
                        setRoutineEditWaActions({});
                        setRoutineEditWaMode((prev) => (prev === 'all' ? 'none' : 'all'));
                      }}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                        routineEditWaMode === 'all'
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                          : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      }`}
                    >
                      <MessageSquare className="h-3 w-3" />
                      Pegar WhatsApp (Reemplazar toda)
                    </button>
                    {(!Array.isArray(routineDraft.days) || routineDraft.days.length < 7) && (
                      <button
                        type="button"
                        onClick={handleAddDayInEditModal}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 hover:border-white/35 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Agregar día
                      </button>
                    )}
                  </div>
                </div>

                {/* Panel WhatsApp (Toda la rutina o Solo el día actual) */}
                {routineEditWaMode !== 'none' && (
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-emerald-300">
                        {routineEditWaMode === 'all'
                          ? 'Pegar rutina completa de WhatsApp (reemplaza todos los días)'
                          : `Reemplazar ejercicios de ${
                              routineDraft.days?.[routineActiveDayIdx]?.label ||
                              `Día ${routineActiveDayIdx + 1}`
                            } (WhatsApp)`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRoutineEditWaMode('none');
                          setRoutineEditWaText('');
                        }}
                        className="text-zinc-400 hover:text-white cursor-pointer"
                        aria-label="Cerrar pegado WhatsApp"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={routineEditWaText}
                      onChange={(e) => {
                        setRoutineEditWaText(e.target.value);
                        setRoutineEditWaActions({});
                      }}
                      placeholder={
                        routineEditWaMode === 'all'
                          ? 'Pega aquí los días y ejercicios desde WhatsApp...'
                          : 'Pega aquí los ejercicios de este día (ej. Press banca 4x10)...'
                      }
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 p-2.5 text-xs font-mono text-white placeholder:text-zinc-600"
                    />
                    {routineEditWaTargetDays.length > 0 && (
                      <div className="space-y-2.5">
                        <SuperAdminWaPreview
                          days={routineEditWaTargetDays}
                          stats={routineEditWaStats}
                          catalog={activeExercisesCatalogForParser}
                          muscleOptions={catalogMuscleOptions}
                          equipmentOptions={catalogEquipmentOptions}
                          maxHeightClass="max-h-56"
                          onPickExercise={(slotKey, exercise) =>
                            setRoutineEditWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'pick', exercise },
                            }))
                          }
                          onConvertToNote={(slotKey, noteText) =>
                            setRoutineEditWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'note', noteText },
                            }))
                          }
                          onDiscardLine={(slotKey) =>
                            setRoutineEditWaActions((prev) => ({
                              ...prev,
                              [slotKey]: { type: 'discard' },
                            }))
                          }
                          onQuickCreateExercise={(slotKey, draft) =>
                            handleQuickCreateCatalogExerciseForWa(
                              setRoutineEditWaActions,
                              slotKey,
                              draft
                            )
                          }
                        />
                        <button
                          type="button"
                          disabled={routineEditWaStats.unresolved > 0}
                          onClick={
                            routineEditWaMode === 'all'
                              ? handleApplyWaReplaceAllInEditModal
                              : handleApplyWaReplaceDayInEditModal
                          }
                          className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:cursor-not-allowed py-2 text-xs font-black text-white cursor-pointer"
                        >
                          {routineEditWaStats.unresolved > 0
                            ? `Resuelve ${routineEditWaStats.unresolved} ejercicio(s) sin validar para aplicar`
                            : routineEditWaMode === 'all'
                            ? 'Aplicar y reemplazar toda la rutina'
                            : 'Aplicar y reemplazar solo este día'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {Array.isArray(routineDraft.days) && routineDraft.days.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {routineDraft.days.map((d, dIdx) => (
                        <button
                          key={dIdx}
                          type="button"
                          onClick={() => {
                            setRoutineActiveDayIdx(dIdx);
                            setRoutineEditConfirmDeleteDayIdx(null);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
                            routineActiveDayIdx === dIdx
                              ? 'bg-[#DC2626] text-white'
                              : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                          }`}
                        >
                          {d.label || `Día ${dIdx + 1}`} ({d.exercises?.length || 0})
                        </button>
                      ))}
                    </div>

                    {(() => {
                      const activeDay = routineDraft.days[routineActiveDayIdx];
                      if (!activeDay) return null;
                      const isConfirmDelDay = routineEditConfirmDeleteDayIdx === routineActiveDayIdx;
                      return (
                        <div className="space-y-2.5">
                          <div className="rounded-xl border border-white/[0.08] bg-zinc-950/90 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={activeDay.focus ?? activeDay.name ?? ''}
                                onChange={(e) =>
                                  setRoutineDraft((prev) => ({
                                    ...prev,
                                    days: prev.days.map((d, idx) =>
                                      idx === routineActiveDayIdx
                                        ? { ...d, focus: e.target.value, name: e.target.value }
                                        : d
                                    ),
                                  }))
                                }
                                placeholder="Título o enfoque del día (ej. Pecho y Tríceps)"
                                className="flex-1 min-w-[160px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setRoutineEditWaText('');
                                  setRoutineEditWaActions({});
                                  setRoutineEditWaMode((prev) =>
                                    prev === 'day' ? 'none' : 'day'
                                  );
                                }}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                                  routineEditWaMode === 'day'
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                                }`}
                              >
                                <MessageSquare className="h-3 w-3" />
                                Reemplazar día
                              </button>
                              {routineDraft.days.length < 7 && (
                                <button
                                  type="button"
                                  onClick={handleDuplicateDayInEditModal}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-900 hover:border-white/35 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 cursor-pointer"
                                  title="Copiar este día como uno nuevo"
                                >
                                  <Copy className="h-3 w-3" /> Duplicar día
                                </button>
                              )}
                              {routineDraft.days.length > 1 &&
                                (isConfirmDelDay ? (
                                  <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-950/60 px-2 py-1 text-[10px]">
                                    <span className="text-rose-200 font-bold">¿Quitar día?</span>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteDayInEditModal(routineActiveDayIdx)}
                                      className="rounded bg-rose-600 px-2 py-0.5 font-black text-white cursor-pointer"
                                    >
                                      Sí
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRoutineEditConfirmDeleteDayIdx(null)}
                                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-300 cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRoutineEditConfirmDeleteDayIdx(routineActiveDayIdx)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-950/30 px-2 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                                    title="Eliminar este día"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                ))}
                            </div>
                          </div>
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
              </div>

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

      {/* Modal Enviar Regalo / Rutina / Anuncio (Remitente fijado como 'Yael') */}
      {giftTargetUser && (
        <SuperAdminGiftModal
          targetMember={giftTargetUser}
          gymName={gymNameById.get(giftTargetUser.gym_id) || 'Black Horse'}
          availableSkins={AVAILABLE_SKINS}
          routinesCatalog={routines}
          exercisesCatalog={activeExercisesCatalogForParser}
          muscleOptions={catalogMuscleOptions}
          equipmentOptions={catalogEquipmentOptions}
          onQuickCreatedExercise={(savedEx) => {
            if (!savedEx?.id) return;
            setExercises((prev) =>
              prev.some((r) => String(r.id) === String(savedEx.id))
                ? prev.map((r) => (String(r.id) === String(savedEx.id) ? savedEx : r))
                : [savedEx, ...prev]
            );
          }}
          onClose={() => setGiftTargetUser(null)}
          onSent={(msg) => setFeedback(msg || '✓ Regalo enviado por Yael')}
        />
      )}

      {/* Modal Edición de Suscripción y Dueño (public.gyms) */}
      {editingGym && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isSavingGymEdit && !isSavingMascotEdit && !isUploadingMascotAvatar) {
              setEditingGym(null);
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#141417] p-5 pb-6 max-h-[88dvh] overflow-y-auto text-white shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">
                  Editar Sucursal · {editingGym.name || editingGym.nombreGym}
                </h3>
                <p className="text-[11px] font-mono text-zinc-400">ID: {editingGym.id}</p>
              </div>
              <button
                type="button"
                disabled={isSavingGymEdit || isSavingMascotEdit}
                onClick={() => setEditingGym(null)}
                className="h-8 w-8 rounded-full border border-zinc-700 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (isSavingGymEdit) return;
                setIsSavingGymEdit(true);
                setErrorMsg('');
                setFeedback('');
                try {
                  const cleanReceptionWa = String(gymEditReceptionWhatsapp || '').replace(/\D/g, '');
                  const [res, opRes] = await Promise.all([
                    updateGymStatusAndExpiryInCloud({
                      gymId: editingGym.id,
                      vigenciaISO: gymEditExpiry || undefined,
                      plan: gymEditPlan,
                      ownerName: gymEditOwnerName,
                      ownerPhone: gymEditOwnerPhone,
                    }),
                    saveGymOperationalConfigToCloud(editingGym.id, {
                      whatsappNumero: cleanReceptionWa,
                    }),
                  ]);
                  if (!res.ok) {
                    setErrorMsg(res.message);
                    return;
                  }
                  if (opRes && !opRes.ok) {
                    setErrorMsg(opRes.message || 'Suscripción guardada, pero falló WhatsApp de Recepción / Barra.');
                    return;
                  }
                  setFeedback(res.message);
                  setEditingGym(null);
                  await loadDashboard();
                } finally {
                  setIsSavingGymEdit(false);
                }
              }}
              className="space-y-3"
            >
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
                <div>
                  <label className="block font-bold text-zinc-300 mb-1">
                    WhatsApp de Recepción / Barra (solo dígitos con lada)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={gymEditReceptionWhatsapp}
                    onChange={(e) => setGymEditReceptionWhatsapp(e.target.value.replace(/\D/g, ''))}
                    placeholder="Ej. 529711234567"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-white placeholder:text-zinc-600"
                  />
                  <p className="mt-1 text-[10px] text-zinc-400 leading-snug">
                    Misma fuente en tiempo real que Configuración en PC (/admin). Si se deja vacío, /mi-gym usará el Teléfono del Dueño.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSavingGymEdit}
                  className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-black text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  {isSavingGymEdit ? 'Guardando...' : 'Guardar suscripción'}
                </button>
              </div>
            </form>

            {/* Sección Mascota Asistente (public.gyms) */}
            <div className="rounded-2xl border border-white/[0.1] bg-zinc-950/75 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-7 w-7 rounded-xl border border-red-500/35 bg-red-500/12 flex items-center justify-center text-red-400 shrink-0">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-white">Mascota Asistente</h4>
                    <p className="text-[10px] text-zinc-400 truncate">Orbe flotante en /mi-gym</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={gymEditMascotEnabled}
                  onClick={() => {
                    setMascotEditError('');
                    setMascotEditFeedback('');
                    setGymEditMascotEnabled((v) => !v);
                  }}
                  className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    gymEditMascotEnabled
                      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <span>{gymEditMascotEnabled ? 'Activa' : 'Desactivada'}</span>
                  <span
                    className={`h-3.5 w-6 rounded-full p-0.5 transition-colors flex items-center ${
                      gymEditMascotEnabled ? 'bg-emerald-500 justify-end' : 'bg-zinc-700 justify-start'
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-white block" />
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-full border border-white/15 bg-[#09090B] flex items-center justify-center overflow-hidden shrink-0">
                  {String(gymEditMascotAvatarUrl || '').trim() &&
                  String(gymEditMascotAvatarUrl || '').trim() !== BLACK_HORSE_MASCOT_PRESET &&
                  !gymEditMascotImgFailed ? (
                    <img
                      src={String(gymEditMascotAvatarUrl).trim()}
                      alt={gymEditMascotName || 'Vista previa mascota'}
                      onError={() => setGymEditMascotImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ObsidianHorseMascotSVG className="h-9 w-9" animated />
                  )}
                </div>
                <div className="flex-1 min-w-0 text-xs">
                  <label className="block font-bold text-zinc-300 mb-1">Nombre de la mascota</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={gymEditMascotName}
                    onChange={(e) => {
                      setMascotEditError('');
                      setMascotEditFeedback('');
                      setGymEditMascotName(e.target.value);
                    }}
                    placeholder="Ej. Oso, Black Horse, Guardián"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <label className="block font-bold text-zinc-300">URL o ruta del avatar</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={gymEditMascotAvatarUrl}
                    onChange={(e) => {
                      setMascotEditError('');
                      setMascotEditFeedback('');
                      setGymEditMascotImgFailed(false);
                      setGymEditMascotAvatarUrl(e.target.value);
                    }}
                    placeholder="/icon-socios-master.jpeg o https://..."
                    className="flex-1 min-w-0 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-[11px] text-white"
                  />
                  <label
                    className={`inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-white/30 px-2.5 py-2 text-[11px] font-bold text-zinc-200 cursor-pointer shrink-0 ${
                      isUploadingMascotAvatar ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{isUploadingMascotAvatar ? 'Subiendo...' : 'Subir'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={isUploadingMascotAvatar}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || isUploadingMascotAvatar) return;
                        setIsUploadingMascotAvatar(true);
                        setMascotEditError('');
                        setMascotEditFeedback('');
                        try {
                          const up = await uploadGymMascotAvatarToStorage(editingGym.id, file);
                          if (!up?.ok || !up.publicUrl) {
                            setMascotEditError(
                              up?.message || 'No se pudo subir el avatar al Storage.'
                            );
                            return;
                          }
                          setGymEditMascotImgFailed(false);
                          setGymEditMascotAvatarUrl(up.publicUrl);
                          setMascotEditFeedback(
                            `${up.message || 'Avatar subido ✓'} Presiona "Guardar mascota".`
                          );
                        } finally {
                          setIsUploadingMascotAvatar(false);
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: 'Caballo Animado (Black Horse)', url: BLACK_HORSE_MASCOT_PRESET },
                      { label: 'Monograma Socios', url: '/icon-socios-master.jpeg' },
                      { label: 'Logo J$O', url: '/logo-jso.png' },
                    ].map((preset) => {
                      const isPicked = String(gymEditMascotAvatarUrl || '').trim() === preset.url;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setMascotEditError('');
                            setMascotEditFeedback('');
                            setGymEditMascotImgFailed(false);
                            setGymEditMascotAvatarUrl(preset.url);
                          }}
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                            isPicked
                              ? 'border-white bg-white text-black'
                              : 'border-white/12 bg-zinc-900 text-zinc-300 hover:border-white/30'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {String(gymEditMascotAvatarUrl || '').trim() !== '' && (
                    <button
                      type="button"
                      disabled={isUploadingMascotAvatar || isSavingMascotEdit}
                      onClick={() => {
                        setMascotEditError('');
                        setGymEditMascotImgFailed(false);
                        setGymEditMascotAvatarUrl('');
                        setMascotEditFeedback('Avatar quitado. Presiona "Guardar mascota" para aplicar.');
                      }}
                      className="rounded-full border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-bold text-rose-200 transition cursor-pointer disabled:opacity-50"
                    >
                      Quitar avatar
                    </button>
                  )}
                </div>
              </div>

              {mascotEditError && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-[11px] font-bold text-red-200">
                  {mascotEditError}
                </div>
              )}
              {mascotEditFeedback && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/45 px-3 py-2 text-[11px] font-bold text-emerald-200">
                  {mascotEditFeedback}
                </div>
              )}

              <div className="flex justify-between items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSavingGymEdit || isSavingMascotEdit}
                  onClick={() => setEditingGym(null)}
                  className="rounded-xl border border-zinc-700 px-3.5 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  disabled={isSavingMascotEdit || isUploadingMascotAvatar}
                  onClick={async () => {
                    if (isSavingMascotEdit || !editingGym?.id) return;
                    setIsSavingMascotEdit(true);
                    setMascotEditError('');
                    setMascotEditFeedback('');
                    try {
                      const res = await updateGymMascotConfigInCloud(editingGym.id, {
                        mascot_enabled: gymEditMascotEnabled,
                        mascot_name: gymEditMascotName,
                        mascot_avatar_url: gymEditMascotAvatarUrl,
                      });
                      if (!res?.ok) {
                        setMascotEditError(res?.message || 'No se pudo guardar la mascota.');
                        return;
                      }
                      setMascotEditFeedback(res.message);
                      if (res.gym) {
                        setEditingGym(res.gym);
                      }
                      await loadDashboard();
                    } finally {
                      setIsSavingMascotEdit(false);
                    }
                  }}
                  className="rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 px-4 py-2 text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {isSavingMascotEdit ? 'Guardando...' : 'Guardar mascota'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Planes Editables por Disciplina (public.membership_plans) */}
      {gymPlansModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!gymPlansModal.saving) setGymPlansModal(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white truncate">
                  Planes por Disciplina · {gymPlansModal.gym?.name || gymPlansModal.gym?.nombreGym || gymPlansModal.gymId}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Pesas, Zumba, Box y Mixto sincronizados en Supabase ({gymPlansModal.gymId})
                </p>
              </div>
              <button
                type="button"
                disabled={gymPlansModal.saving}
                onClick={() => setGymPlansModal(null)}
                className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGymPlansModal((p) => (p ? { ...p, filter: 'all' } : p))}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      gymPlansModal.filter === 'all'
                        ? 'border-white bg-white text-zinc-950'
                        : 'border-white/10 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    Todos ({gymPlansModal.plans.length})
                  </button>
                  {PLAN_DISCIPLINE_OPTIONS.map((opt) => (
                    <button
                      key={`sa-pf-${opt.value}`}
                      type="button"
                      onClick={() => setGymPlansModal((p) => (p ? { ...p, filter: opt.value } : p))}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                        gymPlansModal.filter === opt.value
                          ? 'border-[#DC2626] bg-[#DC2626] text-white'
                          : 'border-white/10 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={gymPlansModal.loading}
                  onClick={() =>
                    setGymPlansModal((prev) => {
                      if (!prev) return prev;
                      const defaultDisc = prev.filter !== 'all' ? prev.filter : 'pesas';
                      const discLabel =
                        PLAN_DISCIPLINE_OPTIONS.find((o) => o.value === defaultDisc)?.label || 'Pesas';
                      return {
                        ...prev,
                        plans: [
                          ...prev.plans,
                          {
                            id: `plan_${Date.now().toString(36)}`,
                            gym_id: prev.gymId,
                            name:
                              defaultDisc === 'pesas'
                                ? `Plan ${prev.plans.length + 1}`
                                : `Mensualidad ${discLabel}`,
                            discipline: defaultDisc,
                            duration_days: 30,
                            price: 500,
                            sort_order: prev.plans.length + 1,
                            is_active: true,
                            active: true,
                            _isLocalNew: true,
                          },
                        ],
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Nuevo plan
                </button>
              </div>

              {gymPlansModal.error && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  {gymPlansModal.error}
                </div>
              )}

              {gymPlansModal.loading ? (
                <div className="py-10 text-center text-xs text-zinc-400">Cargando planes...</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {gymPlansModal.plans
                    .filter((pl) =>
                      gymPlansModal.filter === 'all'
                        ? true
                        : normalizePlanDiscipline(pl.discipline, `${pl.id || ''} ${pl.name || ''}`) ===
                          gymPlansModal.filter
                    )
                    .map((plan) => {
                      const planKey = plan.id || plan.name;
                      const isCore = [
                        'mensual',
                        'estudiante',
                        'quincena',
                        'semana',
                        'visita',
                        'acceso_socios',
                      ].includes(String(plan.id || '').toLowerCase());
                      const discVal = normalizePlanDiscipline(
                        plan.discipline,
                        `${plan.id || ''} ${plan.name || ''}`
                      );
                      const discMeta = getPlanDisciplineBadgeMeta(discVal, plan.name);
                      const updateRow = (patch) =>
                        setGymPlansModal((prev) =>
                          prev
                            ? {
                                ...prev,
                                plans: prev.plans.map((p) =>
                                  (plan.id && p.id ? p.id === plan.id : p.name === plan.name)
                                    ? { ...p, ...patch }
                                    : p
                                ),
                              }
                            : prev
                        );
                      return (
                        <div
                          key={planKey}
                          className="rounded-2xl border border-white/[0.08] bg-zinc-950/90 p-3 space-y-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${discMeta.darkBadgeCls}`}
                            >
                              {discMeta.label}
                            </span>
                            {!isCore && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!plan._isLocalNew && plan.id) {
                                    await deactivateMembershipPlanInCloud(plan.id, gymPlansModal.gymId);
                                  }
                                  setGymPlansModal((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          plans: prev.plans.filter((p) =>
                                            plan.id && p.id ? p.id !== plan.id : p.name !== plan.name
                                          ),
                                        }
                                      : prev
                                  );
                                }}
                                className="rounded-lg p-1 text-zinc-400 hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
                                title="Eliminar plan"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <input
                            type="text"
                            value={plan.name}
                            onChange={(e) => updateRow({ name: e.target.value })}
                            placeholder="Nombre del plan"
                            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-2.5 py-1.5 font-bold text-white"
                          />

                          <div className="grid grid-cols-3 gap-2">
                            <select
                              value={discVal}
                              onChange={(e) => updateRow({ discipline: e.target.value })}
                              style={{ colorScheme: 'dark' }}
                              className="rounded-xl border border-white/10 bg-zinc-900 px-2 py-1.5 font-bold text-white"
                            >
                              {PLAN_DISCIPLINE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min={1}
                              value={plan.duration_days}
                              onChange={(e) =>
                                updateRow({
                                  duration_days:
                                    e.target.value === ''
                                      ? ''
                                      : Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              placeholder="Días"
                              className="rounded-xl border border-white/10 bg-zinc-900 px-2 py-1.5 font-mono font-bold text-white"
                            />
                            <input
                              type="number"
                              min={1}
                              value={plan.price}
                              onChange={(e) =>
                                updateRow({
                                  price: e.target.value === '' ? '' : Number(e.target.value),
                                })
                              }
                              placeholder="MXN"
                              className="rounded-xl border border-white/10 bg-zinc-900 px-2 py-1.5 font-mono font-bold text-white"
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 px-5 py-3.5 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={gymPlansModal.saving}
                onClick={() => setGymPlansModal(null)}
                className="rounded-xl border border-white/10 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={gymPlansModal.loading || gymPlansModal.saving}
                onClick={async () => {
                  setGymPlansModal((p) => (p ? { ...p, saving: true, error: '' } : p));
                  const res = await upsertMembershipPlansToCloud(
                    gymPlansModal.plans,
                    gymPlansModal.gymId
                  );
                  if (!res?.ok) {
                    setGymPlansModal((p) =>
                      p
                        ? { ...p, saving: false, error: res?.message || 'Error guardando planes.' }
                        : p
                    );
                    return;
                  }
                  setFeedback(
                    `✓ Planes de ${
                      gymPlansModal.gym?.name || gymPlansModal.gymId
                    } guardados en Supabase.`
                  );
                  setGymPlansModal(null);
                }}
                className="rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-50 px-4 py-2 text-xs font-black text-white cursor-pointer"
              >
                {gymPlansModal.saving ? 'Guardando...' : 'Guardar planes en la nube'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Productos / Barra & Suplementos sincronizado (public.gym_products / public.products) */}
      {gymProductsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!editingGymProductState) setGymProductsModal(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl border border-white/10 bg-[#121216] text-white shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 shrink-0">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Package className="h-4 w-4 text-emerald-400" />
                  Barra &amp; Productos · {gymProductsModal.gym?.name || gymProductsModal.gymId}
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Sincronizado en vivo con PC /admin y vitrina 2.5D de /mi-gym
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGymProductsModal(null)}
                className="h-8 w-8 rounded-full border border-white/10 bg-zinc-900 flex items-center justify-center text-zinc-300 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-400 font-semibold">
                  {gymProductsModal.products.length} producto(s) registrado(s)
                </span>
                <button
                  type="button"
                  disabled={gymProductsModal.loading}
                  onClick={() => setEditingGymProductState({ open: true, product: null })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 px-3.5 py-2 text-xs font-black text-white cursor-pointer disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Nuevo producto
                </button>
              </div>

              {gymProductsModal.error && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  {gymProductsModal.error}
                </div>
              )}

              {gymProductsModal.loading ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  Cargando catálogo de tienda...
                </div>
              ) : gymProductsModal.products.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/60 p-8 text-center text-xs text-zinc-400">
                  Esta sucursal aún no tiene productos en Supabase. Crea el primero con &ldquo;+ Nuevo producto&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {gymProductsModal.products.map((prod) => {
                    const isInactive = prod.is_active === false || prod.activo === false;
                    const isOut = Number(prod.stock || 0) <= 0;
                    return (
                      <div
                        key={prod.id}
                        className={`rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-3 flex items-center gap-3 ${
                          isInactive ? 'opacity-50' : ''
                        }`}
                      >
                        <div className="h-12 w-12 rounded-xl border border-white/10 bg-[#09090B] flex items-center justify-center overflow-hidden shrink-0">
                          {prod.imagenUrl ? (
                            <img
                              src={prod.imagenUrl}
                              alt={prod.nombre}
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-black text-white truncate">
                            {prod.nombre}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate">
                            {prod.categoria || 'General'} ·{' '}
                            <span className="font-mono font-bold text-zinc-200">
                              ${Number(prod.precioMXN || 0)}
                            </span>
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              isInactive
                                ? 'text-zinc-500'
                                : isOut
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {isInactive
                              ? 'Oculto en tienda'
                              : isOut
                              ? 'Agotado (0 stock)'
                              : `Stock: ${prod.stock}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingGymProductState({ open: true, product: prod })}
                          className="rounded-xl border border-white/10 bg-zinc-900 hover:border-white/30 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 cursor-pointer shrink-0"
                        >
                          Editar
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {editingGymProductState?.open && (
            <ProductFormModal
              product={editingGymProductState.product}
              products={gymProductsModal.products}
              gymId={gymProductsModal.gymId}
              onClose={() => setEditingGymProductState(null)}
              onSaveProduct={async (payload) => {
                const res = await upsertProductToCloud(payload, gymProductsModal.gymId);
                if (!res?.ok) return { ok: false, message: res?.message || 'Error guardando producto.' };
                const savedProd = res.product || payload;
                setGymProductsModal((prev) => {
                  if (!prev) return prev;
                  const exists = prev.products.some((p) => String(p.id) === String(savedProd.id));
                  return {
                    ...prev,
                    products: exists
                      ? prev.products.map((p) => (String(p.id) === String(savedProd.id) ? savedProd : p))
                      : [savedProd, ...prev.products],
                  };
                });
                setFeedback(`✓ Producto "${savedProd.nombre}" sincronizado en Supabase.`);
                setEditingGymProductState(null);
                return { ok: true };
              }}
              onRestockAndPrice={async ({ product, addUnits, newPrice }) => {
                const updatedPayload = {
                  ...product,
                  stock: Math.max(0, Number(product.stock || 0) + Number(addUnits || 0)),
                  precioMXN: Math.max(1, Number(newPrice || product.precioMXN || 1)),
                };
                const res = await upsertProductToCloud(updatedPayload, gymProductsModal.gymId);
                if (!res?.ok) {
                  throw new Error(res?.message || 'No se pudo actualizar stock/precio.');
                }
                const savedProd = res.product || updatedPayload;
                setGymProductsModal((prev) =>
                  prev
                    ? {
                        ...prev,
                        products: prev.products.map((p) =>
                          String(p.id) === String(savedProd.id) ? savedProd : p
                        ),
                      }
                    : prev
                );
                setFeedback(`✓ Stock y precio de "${savedProd.nombre}" actualizados.`);
                setEditingGymProductState(null);
              }}
              onDeleteProduct={async (prod) => {
                const res = await deleteOrDeactivateProductInCloud(prod.id, gymProductsModal.gymId);
                if (!res?.ok) {
                  return { ok: false, message: res?.message || 'No se pudo eliminar.' };
                }
                setGymProductsModal((prev) =>
                  prev
                    ? {
                        ...prev,
                        products: res.softDeleted
                          ? prev.products.map((p) =>
                              String(p.id) === String(prod.id)
                                ? { ...p, is_active: false, activo: false }
                                : p
                            )
                          : prev.products.filter((p) => String(p.id) !== String(prod.id)),
                      }
                    : prev
                );
                setFeedback(
                  res.softDeleted
                    ? `Producto "${prod.nombre}" ocultado de tienda.`
                    : `Producto "${prod.nombre}" eliminado.`
                );
                setEditingGymProductState(null);
                return { ok: true };
              }}
            />
          )}
        </div>
      )}

      {/* Modal Ficha Completa de Usuario (Foto clicable + Datos + Racha + Privilegios VIP) */}
      {selectedUserDetail && (() => {
        const detailWaUrl = buildWhatsAppUrl(
          selectedUserDetail.phone,
          `Hola ${selectedUserDetail.name || ''}, te contactamos de ${
            gymNameById.get(selectedUserDetail.gym_id) || 'Black Horse'
          }.`
        );
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setSelectedUserDetail(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          >
            {/* Header fijo */}
            <div className="p-5 pb-3.5 border-b border-white/[0.08] space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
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
                        className="h-14 w-14 rounded-2xl object-cover border border-white/15 group-hover:border-white transition"
                      />
                      <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-zinc-900 border border-white/20 flex items-center justify-center text-white shadow">
                        <ZoomIn className="h-2.5 w-2.5" />
                      </span>
                    </button>
                  ) : (
                    <span className="h-14 w-14 rounded-2xl border border-white/15 bg-zinc-900 text-zinc-200 font-black text-xl flex items-center justify-center shrink-0">
                      {String(selectedUserDetail.name || '?').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                      {isRealVipMember(selectedUserDetail) && (
                        <span className="rounded bg-amber-500/15 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          ✨ VIP
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-white break-words leading-snug">
                      {selectedUserDetail.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span className="truncate">
                        {gymNameById.get(selectedUserDetail.gym_id) || selectedUserDetail.gym_id}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            navigator.clipboard?.writeText(String(selectedUserDetail.id));
                            setCopiedUserId(String(selectedUserDetail.id));
                            setTimeout(() => setCopiedUserId(''), 1800);
                          } catch {
                            // ignorar si clipboard no disponible
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 hover:text-white cursor-pointer"
                      >
                        {copiedUserId === String(selectedUserDetail.id) ? (
                          <>
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                            <span className="text-emerald-300">ID copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-2.5 w-2.5" />
                            <span>Copiar ID</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUserDetail(null)}
                  className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Cerrar ficha de usuario"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Accesos rápidos arriba */}
              <div className="flex items-center gap-2">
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
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-zinc-900 py-2 text-xs font-bold text-white hover:border-[#DC2626] cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#DC2626]" />
                  Editar Tel / NIP
                </button>
                {detailWaUrl && (
                  <a
                    href={detailWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 transition"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                )}
                {selectedUserDetail.targetType === 'member' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedUserDetail;
                      setSelectedUserDetail(null);
                      setGiftTargetUser(target);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer transition"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    Enviar regalo
                  </button>
                )}
              </div>
            </div>

            {/* Cuerpo scrollable */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-white/[0.07] bg-zinc-950/90 p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Teléfono</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {selectedUserDetail.phone || 'Sin registrar'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-zinc-950/90 p-3">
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
                <div className="rounded-xl border border-white/[0.07] bg-zinc-950/90 p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Racha Actual</div>
                  <div className="font-mono font-bold text-amber-300 mt-0.5">
                    {selectedUserDetail.targetType === 'member'
                      ? `${selectedUserDetail.streak} ${selectedUserDetail.streak === 1 ? 'día' : 'días'}`
                      : 'Staff'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-zinc-950/90 p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-400">Membresía</div>
                  <div className="font-bold text-white mt-0.5">
                    {selectedUserDetail.status || 'Activo'}
                    {selectedUserDetail.expiryDate ? ` · ${selectedUserDetail.expiryDate}` : ''}
                  </div>
                </div>
              </div>

              {selectedUserDetail.targetType === 'member' && (
                <div className="rounded-2xl border border-amber-500/25 bg-zinc-950/85 p-3.5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Crown className="h-4 w-4 text-amber-400" /> Privilegios VIP y Apariencia
                    </div>
                    <span className="text-[10px] font-semibold text-zinc-400">
                      {selectedUserDetail.plan || 'Membresía'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
                      Límite de rutinas simultáneas
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setVipMaxRoutinesDraft(num)}
                          className={`rounded-xl border py-2 text-xs font-black cursor-pointer transition ${
                            vipMaxRoutinesDraft === num
                              ? 'border-[#DC2626] bg-[#DC2626] text-white'
                              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/25'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-zinc-300">
                        Skins VIP del socio
                      </label>
                      {vipActiveSkinDraft && REAL_VIP_SKIN_SET.has(vipActiveSkinDraft) && (
                        <button
                          type="button"
                          onClick={() => setVipActiveSkinDraft('')}
                          className="text-[10px] font-bold text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Usar estándar Black Horse
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {AVAILABLE_SKINS.map((sk) => {
                        const isEquipped = vipActiveSkinDraft === sk.id;
                        const isUnlocked = isEquipped || vipSkinsDraft.includes(sk.id);
                        return (
                          <div
                            key={sk.id}
                            className={`rounded-xl border p-2.5 space-y-2 transition ${
                              isEquipped
                                ? sk.borderActiveClass
                                : isUnlocked
                                ? 'border-amber-500/40 bg-amber-950/20 text-amber-100'
                                : 'border-white/[0.08] bg-zinc-900/75 text-zinc-400'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`h-8 w-8 rounded-lg shrink-0 border border-white/20 shadow-inner ${sk.swatchClass}`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-black text-white truncate">
                                  {sk.label}
                                </div>
                                <div className="text-[10px] text-zinc-400 truncate">
                                  {sk.subtitle}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/[0.06]">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isUnlocked) {
                                    setVipSkinsDraft((prev) => prev.filter((x) => x !== sk.id));
                                    if (isEquipped) setVipActiveSkinDraft('');
                                  } else {
                                    setVipSkinsDraft((prev) =>
                                      prev.includes(sk.id) ? prev : [...prev, sk.id]
                                    );
                                  }
                                }}
                                className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer transition ${
                                  isUnlocked
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-zinc-800 text-zinc-300 hover:text-white'
                                }`}
                              >
                                {isUnlocked ? '✓ Desbloqueada' : 'Desbloquear'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEquipped) {
                                    setVipActiveSkinDraft('');
                                  } else {
                                    setVipActiveSkinDraft(sk.id);
                                    setVipSkinsDraft((prev) =>
                                      prev.includes(sk.id) ? prev : [...prev, sk.id]
                                    );
                                  }
                                }}
                                className={`rounded-lg px-2 py-1 text-[10px] font-black cursor-pointer transition ${
                                  isEquipped
                                    ? 'bg-[#DC2626] text-white'
                                    : 'border border-white/[0.1] bg-zinc-950 text-zinc-300 hover:text-white'
                                }`}
                              >
                                {isEquipped ? 'Equipada' : 'Equipar'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-zinc-900/70 px-3 py-2.5 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-zinc-200">
                        Excluir del ranking de rachas (Salón de la Fama)
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Ideal para coaches o staff: conserva su racha personal sin aparecer en Top 10.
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
                </div>
              )}
            </div>

            {/* Footer fijo */}
            <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cerrar
              </button>
              {selectedUserDetail.targetType === 'member' && (
                <button
                  type="button"
                  disabled={isSavingVipPrivileges}
                  onClick={handleSaveVipPrivileges}
                  className="flex-[1.5] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] text-white py-2.5 text-xs font-black hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {isSavingVipPrivileges ? 'Guardando...' : 'Guardar cambios'}
                </button>
              )}
            </div>
          </div>
        </div>
        );
      })()}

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

      {/* Modal confirmación segura de acción en Gym (+30 días / Suspender / Reactivar) */}
      {gymConfirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isRunningGymConfirmAction) setGymConfirmAction(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#121216] p-5 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                  gymConfirmAction.type === 'extend30'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : gymConfirmAction.nextStatus === 'suspended'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {gymConfirmAction.type === 'extend30' ? (
                  <Calendar className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-black text-white">
                  {gymConfirmAction.type === 'extend30'
                    ? 'Confirmar renovación +30 días'
                    : gymConfirmAction.nextStatus === 'suspended'
                    ? '¿Suspender sucursal?'
                    : '¿Reactivar sucursal?'}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {gymConfirmAction.type === 'extend30' ? (
                    <>
                      Se renovará{' '}
                      <span className="font-bold text-white">
                        {gymConfirmAction.gym?.name || gymConfirmAction.gym?.nombreGym}
                      </span>{' '}
                      hasta el{' '}
                      <span className="font-mono font-bold text-emerald-300">
                        {gymConfirmAction.nextISO}
                      </span>
                      .
                    </>
                  ) : gymConfirmAction.nextStatus === 'suspended' ? (
                    <>
                      <span className="font-bold text-white">
                        {gymConfirmAction.gym?.name || gymConfirmAction.gym?.nombreGym}
                      </span>{' '}
                      quedará suspendido y bloqueará su acceso administrativo hasta reactivarlo.
                    </>
                  ) : (
                    <>
                      <span className="font-bold text-white">
                        {gymConfirmAction.gym?.name || gymConfirmAction.gym?.nombreGym}
                      </span>{' '}
                      volverá a estar activo de inmediato.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isRunningGymConfirmAction}
                onClick={() => setGymConfirmAction(null)}
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isRunningGymConfirmAction}
                onClick={handleConfirmGymAction}
                className={`flex-1 rounded-xl py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-50 ${
                  gymConfirmAction.type === 'toggle_status' &&
                  gymConfirmAction.nextStatus === 'suspended'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#DC2626] hover:bg-red-700'
                }`}
              >
                {isRunningGymConfirmAction ? 'Aplicando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Anuncio Patrocinado con Vista Previa en Vivo */}
      {sponsoredModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isSavingSponsored) setSponsoredModalOpen(false);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveSponsoredPost}
            className="w-full max-w-lg rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.08] shrink-0">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-[#DC2626]" />
                {sponsoredIdDraft ? 'Editar anuncio patrocinado' : 'Nuevo anuncio global'}
              </h3>
              <button
                type="button"
                onClick={() => setSponsoredModalOpen(false)}
                className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Cerrar modal de anuncio"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-3.5">
              {/* Vista previa en tiempo real */}
              <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#171311] via-[#111216] to-[#0B0C0F] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-200">
                    Vista previa en vivo
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-400 truncate">
                    {sponsoredAllGymsDraft
                      ? 'Todos los gyms'
                      : sponsoredTargetGymsDraft.length > 0
                      ? sponsoredTargetGymsDraft
                          .map((id) => gymNameById.get(id) || id)
                          .join(', ')
                      : 'Sin sucursal elegida'}
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  {sponsoredImageDraft ? (
                    <img
                      src={sponsoredImageDraft}
                      alt={sponsoredTitleDraft || 'Anuncio'}
                      className="h-14 w-14 rounded-xl object-cover border border-white/15 shrink-0 bg-black"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-xl border border-white/10 bg-zinc-900 flex items-center justify-center shrink-0">
                      <ImageIcon className="h-5 w-5 text-zinc-600" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-[11px] font-bold text-zinc-400">
                      {sponsoredSponsorDraft || 'Nombre del patrocinador'}
                    </div>
                    <div className="text-sm font-black text-white break-words">
                      {sponsoredTitleDraft || 'Título del anuncio'}
                    </div>
                    {sponsoredDescDraft && (
                      <p className="text-xs text-zinc-300 line-clamp-2">{sponsoredDescDraft}</p>
                    )}
                    {sponsoredCtaLabelDraft && (
                      <div className="pt-1">
                        <span className="inline-flex items-center rounded-lg bg-[#DC2626] px-2.5 py-1 text-[10px] font-black text-white">
                          {sponsoredCtaLabelDraft}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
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
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600"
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
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600"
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
                  className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600"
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
                      className="flex-1 min-w-0 rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-600"
                    />
                    <label className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900 hover:bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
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
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      URL destino
                    </label>
                    <input
                      type="url"
                      value={sponsoredCtaUrlDraft}
                      onChange={(e) => setSponsoredCtaUrlDraft(e.target.value)}
                      placeholder="https://wa.me/..."
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-600"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Vigente desde (opcional)
                  </label>
                  <input
                    type="date"
                    style={{ colorScheme: 'dark' }}
                    value={String(sponsoredStartsAtDraft || '').slice(0, 10)}
                    onChange={(e) => setSponsoredStartsAtDraft(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Vigente hasta (opcional)
                  </label>
                  <input
                    type="date"
                    style={{ colorScheme: 'dark' }}
                    value={String(sponsoredEndsAtDraft || '').slice(0, 10)}
                    onChange={(e) => setSponsoredEndsAtDraft(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div className="flex items-end">
                  <label className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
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

              <div className="space-y-2 rounded-xl border border-white/[0.08] bg-zinc-950/70 p-3">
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
                              : 'border-white/[0.1] bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {g.name || g.nombreGym || gid}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSponsoredModalOpen(false)}
                className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingSponsored || isUploadingSponsoredImg}
                className="flex-[1.6] rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-50 py-2.5 text-xs font-black text-white cursor-pointer"
              >
                {isSavingSponsored
                  ? 'Guardando...'
                  : sponsoredIdDraft
                  ? 'Guardar cambios'
                  : 'Publicar anuncio'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmación de eliminación múltiple en Moderación */}
      {moderationConfirmBulkDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isBulkDeletingModeration) setModerationConfirmBulkDelete(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-rose-500/35 bg-[#121216] p-5 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-2xl border border-rose-500/40 bg-rose-500/15 flex items-center justify-center text-rose-300 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-white">
                  ¿Eliminar {moderationSelectedKeys.length} elemento(s)?
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Se borrarán permanentemente de la comunidad los posts y comentarios seleccionados.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isBulkDeletingModeration}
                onClick={() => setModerationConfirmBulkDelete(false)}
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkDeletingModeration}
                onClick={handleBulkDeleteModeration}
                className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-700 py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-50"
              >
                {isBulkDeletingModeration ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Temporada (Premios) */}
      {seasonModalOpen && (() => {
        const hasDefaultGym = gyms.some((g) => String(g.id || g.gym_id) === 'default');
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setSeasonModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveSeason}
            className="w-full max-w-lg rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.08] shrink-0">
              <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" />
                {seasonIdDraft ? 'Editar temporada' : 'Nueva temporada'}
              </h3>
              <button
                type="button"
                onClick={() => setSeasonModalOpen(false)}
                className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                aria-label="Cerrar modal de temporada"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-3.5">
              {/* Tarjeta borrador claramente rotulada */}
              <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-[#19140E] via-[#141417] to-[#111114] p-3.5 space-y-2">
                <div className="text-[9px] font-black uppercase tracking-[0.18em] text-amber-300/90">
                  VISTA PREVIA (BORRADOR)
                </div>
                <div className="flex items-center gap-3.5">
                  {seasonImgDraft ? (
                    <img
                      src={seasonImgDraft}
                      alt={seasonPrizeDraft || 'Premio'}
                      className="h-14 w-14 rounded-2xl object-cover border border-amber-400/40 shrink-0 bg-black"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
                      <Trophy className="h-6 w-6 text-amber-400" />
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
                          : 'FINALIZADA'}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-amber-300">
                        {seasonLabelDraft || 'T01'} ·{' '}
                        {gymNameById.get(seasonGymDraft) || seasonGymDraft || 'Black Horse'}
                      </span>
                    </div>
                    <div className="text-sm font-black text-white break-words leading-snug">
                      {seasonTitleDraft || 'Temporada sin título'}
                    </div>
                    <div className="text-xs font-semibold text-amber-200 break-words">
                      🎁 {seasonPrizeDraft || 'Sin premio definido'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Sucursal
                  </label>
                  <select
                    value={seasonGymDraft}
                    onChange={(e) => setSeasonGymDraft(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    {!hasDefaultGym && (
                      <option value="default">
                        {gymNameById.get('default') || 'Black Horse Principal'}
                      </option>
                    )}
                    {gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name || g.nombreGym || g.id}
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
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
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
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white"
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
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Fecha y hora de cierre
                  </label>
                  <input
                    type="datetime-local"
                    style={{ colorScheme: 'dark' }}
                    value={seasonDateDraft}
                    onChange={(e) => setSeasonDateDraft(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Estado
                  </label>
                  <select
                    value={seasonStatusDraft}
                    onChange={(e) => setSeasonStatusDraft(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="activa">Activa</option>
                    <option value="programada">Programada</option>
                    <option value="finalizada">Finalizada</option>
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
                    className="flex-1 min-w-[200px] rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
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
            </div>

            <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex gap-2 shrink-0">
              <button
                type="button"
                disabled={isSavingSeason}
                onClick={() => setSeasonModalOpen(false)}
                className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingSeason}
                className="flex-[1.6] rounded-xl bg-[#DC2626] hover:bg-red-700 py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSavingSeason
                  ? 'Guardando...'
                  : seasonIdDraft
                  ? 'Guardar cambios'
                  : 'Crear temporada'}
              </button>
            </div>
          </form>
        </div>
        );
      })()}

      {/* Confirmación segura de Finalizar / Eliminar temporada */}
      {seasonConfirmAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isRunningSeasonAction) setSeasonConfirmAction(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#121216] p-5 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                  seasonConfirmAction.type === 'delete'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                }`}
              >
                {seasonConfirmAction.type === 'delete' ? (
                  <Trash2 className="h-5 w-5" />
                ) : (
                  <Trophy className="h-5 w-5" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-white">
                  {seasonConfirmAction.type === 'delete'
                    ? '¿Eliminar temporada?'
                    : '¿Finalizar temporada?'}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {seasonConfirmAction.type === 'delete' ? (
                    <>
                      Se eliminará permanentemente{' '}
                      <span className="font-bold text-white">
                        {seasonConfirmAction.roulette?.season_label} ·{' '}
                        {seasonConfirmAction.roulette?.title ||
                          seasonConfirmAction.roulette?.prize_name}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Se cerrará{' '}
                      <span className="font-bold text-white">
                        {seasonConfirmAction.roulette?.season_label} ·{' '}
                        {seasonConfirmAction.roulette?.title ||
                          seasonConfirmAction.roulette?.prize_name}
                      </span>{' '}
                      y se coronará al líder vigente si hay participantes elegibles.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isRunningSeasonAction}
                onClick={() => setSeasonConfirmAction(null)}
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isRunningSeasonAction}
                onClick={handleConfirmSeasonAction}
                className={`flex-1 rounded-xl py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-50 ${
                  seasonConfirmAction.type === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#DC2626] hover:bg-red-700'
                }`}
              >
                {isRunningSeasonAction
                  ? 'Procesando...'
                  : seasonConfirmAction.type === 'delete'
                  ? 'Sí, eliminar'
                  : 'Sí, finalizar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmación segura de eliminar rutina desde tarjeta */}
      {routineCardDeleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => {
            if (!isDeletingCardRoutine) setRoutineCardDeleteTarget(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-rose-500/35 bg-[#121216] p-5 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-2xl border border-rose-500/40 bg-rose-500/15 flex items-center justify-center text-rose-300 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-black text-white">¿Eliminar rutina?</h3>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  Se borrará permanentemente{' '}
                  <span className="font-bold text-white">
                    {cleanRoutineDisplayTitle(routineCardDeleteTarget.title || 'Rutina')}
                  </span>
                  {routineCardDeleteTarget.member_name
                    ? ` (${routineCardDeleteTarget.member_name})`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isDeletingCardRoutine}
                onClick={() => setRoutineCardDeleteTarget(null)}
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingCardRoutine}
                onClick={handleConfirmDeleteCardRoutine}
                className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-700 py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-50"
              >
                {isDeletingCardRoutine ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Ejercicio del Catálogo (public.gym_exercises sin borrar IDs) */}
      {editingCatalogExercise && (() => {
        const currentMuscle = String(editingCatalogExercise.muscle_group || 'General');
        const currentEquip = String(editingCatalogExercise.equipment_type || 'Máquina');
        const muscleChoices = catalogMuscleOptions.some(
          (m) => m.toLowerCase() === currentMuscle.toLowerCase()
        )
          ? catalogMuscleOptions
          : [currentMuscle, ...catalogMuscleOptions];
        const equipChoices = catalogEquipmentOptions.some(
          (eq) => eq.toLowerCase() === currentEquip.toLowerCase()
        )
          ? catalogEquipmentOptions
          : [currentEquip, ...catalogEquipmentOptions];
        const mediaPreviewUrl = String(editingCatalogExercise.animation_url || '').trim();
        const previewIsVideo = /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(mediaPreviewUrl);
        const isUploadingThis =
          uploadingExerciseId ===
          (editingCatalogExercise.id ? String(editingCatalogExercise.id) : 'new-exercise');

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => {
              if (!isSavingCatalogExercise) setEditingCatalogExercise(null);
            }}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveCatalogExerciseModal}
              className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.08] shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                    <Dumbbell className="h-4 w-4 text-[#DC2626]" />
                    {editingCatalogExercise.id ? 'Editar ejercicio' : 'Nuevo ejercicio'}
                  </h3>
                  {editingCatalogExercise.id && (
                    <p className="text-[10px] text-emerald-300/90 mt-0.5">
                      Conserva el mismo ID para proteger rutinas y máquinas existentes
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isSavingCatalogExercise}
                  onClick={() => setEditingCatalogExercise(null)}
                  className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                  aria-label="Cerrar editor de ejercicio"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-3.5">
                {exerciseSizeWarning && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/45 px-3 py-2 text-[11px] font-semibold text-amber-200">
                    ⚠️ {exerciseSizeWarning}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Nombre del ejercicio
                  </label>
                  <input
                    type="text"
                    required
                    value={editingCatalogExercise.name}
                    onChange={(e) =>
                      setEditingCatalogExercise((prev) =>
                        prev ? { ...prev, name: e.target.value } : prev
                      )
                    }
                    placeholder="Ej. Aductores en máquina"
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Grupo muscular
                    </label>
                    <select
                      value={editingCatalogExercise.muscle_group}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, muscle_group: e.target.value } : prev
                        )
                      }
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      {muscleChoices.map((m) => (
                        <option key={`ed-m-${m}`} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Equipo
                    </label>
                    <select
                      value={editingCatalogExercise.equipment_type}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, equipment_type: e.target.value } : prev
                        )
                      }
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      {equipChoices.map((eq) => (
                        <option key={`ed-eq-${eq}`} value={eq}>
                          {eq}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Máquina relacionada (opcional)
                  </label>
                  <input
                    type="text"
                    value={editingCatalogExercise.machine_name}
                    onChange={(e) =>
                      setEditingCatalogExercise((prev) =>
                        prev ? { ...prev, machine_name: e.target.value } : prev
                      )
                    }
                    placeholder="Ej. Aductor / Abductor Dual"
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Aliases / Sinónimos (separados por coma)
                  </label>
                  <input
                    type="text"
                    value={editingCatalogExercise.aliasesText || ''}
                    onChange={(e) =>
                      setEditingCatalogExercise((prev) =>
                        prev ? { ...prev, aliasesText: e.target.value } : prev
                      )
                    }
                    placeholder="Ej. Peck Deck, Pec Fly, Mariposa"
                    className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Patrón (movement_pattern)
                    </label>
                    <input
                      type="text"
                      value={editingCatalogExercise.movement_pattern || ''}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, movement_pattern: e.target.value } : prev
                        )
                      }
                      placeholder="Ej. hip_adduction, shrug"
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Clave máquina (equipment_key)
                    </label>
                    <input
                      type="text"
                      value={editingCatalogExercise.equipment_key || ''}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, equipment_key: e.target.value } : prev
                        )
                      }
                      placeholder="Ej. pec_deck, abductor_dual"
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Nivel mínimo (min_level)
                    </label>
                    <select
                      value={editingCatalogExercise.min_level || ''}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, min_level: e.target.value } : prev
                        )
                      }
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">Todos</option>
                      <option value="beginner">Principiante</option>
                      <option value="intermediate">Intermedio</option>
                      <option value="advanced">Avanzado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Evitar lesiones (comas)
                    </label>
                    <input
                      type="text"
                      value={editingCatalogExercise.avoidInjuriesText || ''}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, avoidInjuriesText: e.target.value } : prev
                        )
                      }
                      placeholder="Ej. shoulder, lower_back"
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingCatalogExercise.is_compound)}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, is_compound: e.target.checked } : prev
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#DC2626]"
                    />
                    <span>Compuesto</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-zinc-950 px-3 py-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingCatalogExercise.high_lumbar_load)}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, high_lumbar_load: e.target.checked } : prev
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#DC2626]"
                    />
                    <span>Alta carga lumbar</span>
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Media / Animación (MP4, WebM, GIF o WebP)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={editingCatalogExercise.animation_url}
                      onChange={(e) =>
                        setEditingCatalogExercise((prev) =>
                          prev ? { ...prev, animation_url: e.target.value } : prev
                        )
                      }
                      placeholder="https://.../animacion.gif o .mp4"
                      className="flex-1 min-w-0 rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                    <label className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-white/[0.1] bg-zinc-900 hover:bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{isUploadingThis ? 'Subiendo...' : 'Subir'}</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,image/gif,image/webp"
                        disabled={isUploadingThis}
                        className="hidden"
                        onChange={(e) => {
                          const picked = e.target.files?.[0];
                          e.target.value = '';
                          if (picked) {
                            void handleUploadExerciseAnimationFile(
                              editingCatalogExercise,
                              picked,
                              (uploadedUrl) =>
                                setEditingCatalogExercise((prev) =>
                                  prev ? { ...prev, animation_url: uploadedUrl } : prev
                                )
                            );
                          }
                        }}
                      />
                    </label>
                  </div>

                  {mediaPreviewUrl && (
                    <div className="rounded-2xl border border-white/[0.08] bg-black overflow-hidden h-40 flex items-center justify-center">
                      {previewIsVideo ? (
                        <video
                          src={mediaPreviewUrl}
                          autoPlay
                          loop
                          muted
                          playsInline
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <img
                          src={mediaPreviewUrl}
                          alt={editingCatalogExercise.name || 'Vista previa'}
                          className="h-full w-full object-contain"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSavingCatalogExercise}
                  onClick={() => setEditingCatalogExercise(null)}
                  className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingCatalogExercise || isUploadingThis}
                  className="flex-[1.6] rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-50 py-2.5 text-xs font-black text-white cursor-pointer"
                >
                  {isSavingCatalogExercise ? 'Guardando...' : 'Guardar ejercicio'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Modal + Nueva Rutina (Pegar desde WhatsApp o Armar manual) */}
      {newRoutineModalOpen && (() => {
        const hasDefaultGym = gyms.some((g) => String(g.id || g.gym_id) === 'default');
        const activeManualDay = newRoutineManualDays[newRoutineManualActiveDayIdx] || null;
        const manualCatalogResults = activeExercisesCatalogForParser
          .filter((ex) => {
            const q = String(newRoutineManualExSearch || '').trim().toLowerCase();
            if (!q) return false;
            return `${ex.name} ${ex.muscle_group} ${ex.equipment_type}`
              .toLowerCase()
              .includes(q);
          })
          .slice(0, 8);
        const selectedMemberObj = members.find(
          (m) => String(m.id) === String(newRoutineMemberId)
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
            onClick={() => {
              if (!isSavingNewRoutine) setNewRoutineModalOpen(false);
            }}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveNewRoutineModal}
              className="w-full max-w-2xl rounded-3xl border border-white/[0.1] bg-[#111115] text-white shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] space-y-3 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                    <Dumbbell className="h-4 w-4 text-[#DC2626]" /> Nueva rutina
                  </h3>
                  <button
                    type="button"
                    disabled={isSavingNewRoutine}
                    onClick={() => setNewRoutineModalOpen(false)}
                    className="h-8 w-8 rounded-full border border-white/15 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                    aria-label="Cerrar constructor de rutina"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Selector de modo: WhatsApp (default) | Armar manual */}
                <div className="grid grid-cols-2 rounded-2xl border border-white/[0.08] bg-zinc-950 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setNewRoutineMode('whatsapp')}
                    className={`rounded-xl py-2 px-3 text-xs font-black transition cursor-pointer ${
                      newRoutineMode === 'whatsapp'
                        ? 'bg-[#DC2626] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Pegar desde WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewRoutineMode('manual')}
                    className={`rounded-xl py-2 px-3 text-xs font-black transition cursor-pointer ${
                      newRoutineMode === 'manual'
                        ? 'bg-[#DC2626] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Armar manual
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
                {/* Destino: Plantilla General vs Asignar a Socio */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Tipo de rutina
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-zinc-950 p-1">
                      <button
                        type="button"
                        onClick={() => setNewRoutineTargetKind('template')}
                        className={`rounded-lg py-1.5 text-[11px] font-black cursor-pointer ${
                          newRoutineTargetKind === 'template'
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Plantilla General
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRoutineTargetKind('member')}
                        className={`rounded-lg py-1.5 text-[11px] font-black cursor-pointer ${
                          newRoutineTargetKind === 'member'
                            ? 'bg-[#DC2626] text-white'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        Asignar a Socio
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Gimnasio / Sucursal
                    </label>
                    <select
                      value={newRoutineGymId}
                      onChange={(e) => {
                        setNewRoutineGymId(e.target.value);
                        setNewRoutineMemberId('');
                      }}
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      {!hasDefaultGym && (
                        <option value="default">
                          {gymNameById.get('default') || 'Black Horse Principal'}
                        </option>
                      )}
                      {gyms.map((g) => (
                        <option key={`nr-gym-${g.id}`} value={g.id}>
                          {g.name || g.nombreGym || g.id}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {newRoutineTargetKind === 'member' && (
                  <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Socio destinatario
                      </label>
                      {selectedMemberObj && (
                        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          ✓ {selectedMemberObj.nombre || selectedMemberObj.name}
                        </span>
                      )}
                    </div>
                    <input
                      type="search"
                      value={newRoutineMemberQuery}
                      onChange={(e) => setNewRoutineMemberQuery(e.target.value)}
                      placeholder="Buscar socio por nombre o teléfono..."
                      className="w-full rounded-xl border border-white/[0.08] bg-zinc-900 px-3 py-2 text-xs text-white"
                    />
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {newRoutineMemberCandidates.map((m) => {
                        const isChosen = String(newRoutineMemberId) === String(m.id);
                        return (
                          <button
                            key={`nr-mem-${m.id}`}
                            type="button"
                            onClick={() => setNewRoutineMemberId(String(m.id))}
                            className={`w-full text-left rounded-xl border px-3 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer ${
                              isChosen
                                ? 'border-[#DC2626] bg-[#DC2626]/20 text-white font-bold'
                                : 'border-white/[0.06] bg-zinc-900/70 text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            <span className="truncate">{m.nombre || m.name}</span>
                            <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                              {m.telefono || m.phone || gymNameById.get(m.gym_id) || m.gym_id}
                            </span>
                          </button>
                        );
                      })}
                      {newRoutineMemberCandidates.length === 0 && (
                        <p className="text-[11px] text-zinc-500 py-1 text-center">
                          No hay socios que coincidan en esta sucursal.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Nombre de la rutina
                    </label>
                    <input
                      type="text"
                      value={newRoutineTitle}
                      onChange={(e) => setNewRoutineTitle(e.target.value)}
                      placeholder="Ej. Hipertrofia PPL 5 días"
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Coach responsable
                    </label>
                    <select
                      aria-label="Coach responsable de nueva rutina"
                      value={newRoutineCoachId}
                      onChange={(e) => setNewRoutineCoachId(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-white"
                    >
                      <option value="">Oficial del Gimnasio</option>
                      {coaches
                        .filter((c) => {
                          if (!c) return false;
                          const active = c.active !== undefined ? Boolean(c.active) : c.is_active !== false;
                          if (!active) return false;
                          const cGym = String(c.gym_id || 'default').trim();
                          const tGym = String(newRoutineGymId || 'default').trim();
                          return cGym === tGym;
                        })
                        .map((c) => (
                          <option key={`nr-coach-${c.id}`} value={String(c.id)}>
                            {c.name}{c.specialty ? ` · ${c.specialty}` : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Dirigido a (target_gender)
                    </label>
                    <select
                      value={newRoutineTargetGender}
                      onChange={(e) => setNewRoutineTargetGender(e.target.value)}
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-white"
                    >
                      {ROUTINE_TARGET_GENDER_OPTIONS.map((opt) => (
                        <option key={`sa-nr-tg-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Objetivo (goal)
                    </label>
                    <select
                      value={newRoutineGoal}
                      onChange={(e) => setNewRoutineGoal(e.target.value)}
                      style={{ colorScheme: 'dark' }}
                      className="w-full rounded-xl border border-white/[0.1] bg-zinc-950 px-3 py-2 text-xs sm:text-sm text-white"
                    >
                      {ROUTINE_GOAL_OPTIONS.map((opt) => (
                        <option key={`sa-nr-gl-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {newRoutineMode === 'whatsapp' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                        Pega la rutina de WhatsApp (días, series × reps, biseries)
                      </label>
                      <textarea
                        rows={7}
                        value={newRoutineWaText}
                        onChange={(e) => {
                          setNewRoutineWaText(e.target.value);
                          setWaNewRoutineActions({});
                        }}
                        placeholder={'Ejemplo:\nDía 1: Pecho y Tríceps\nPress plano con barra 4x10\nAperturas en máquina 4x12\n\nDía 2: Espalda y Bíceps\nJalón al pecho 4x10...'}
                        className="w-full rounded-2xl border border-white/[0.1] bg-zinc-950 p-3 text-xs text-white font-mono leading-relaxed placeholder:text-zinc-600"
                      />
                    </div>

                    {waNewRoutineDays.length > 0 ? (
                      <SuperAdminWaPreview
                        days={waNewRoutineDays}
                        stats={waNewRoutineStats}
                        catalog={activeExercisesCatalogForParser}
                        muscleOptions={catalogMuscleOptions}
                        equipmentOptions={catalogEquipmentOptions}
                        maxHeightClass="max-h-72"
                        onPickExercise={(slotKey, exercise) =>
                          setWaNewRoutineActions((prev) => ({
                            ...prev,
                            [slotKey]: { type: 'pick', exercise },
                          }))
                        }
                        onConvertToNote={(slotKey, noteText) =>
                          setWaNewRoutineActions((prev) => ({
                            ...prev,
                            [slotKey]: { type: 'note', noteText },
                          }))
                        }
                        onDiscardLine={(slotKey) =>
                          setWaNewRoutineActions((prev) => ({
                            ...prev,
                            [slotKey]: { type: 'discard' },
                          }))
                        }
                        onQuickCreateExercise={(slotKey, draft) =>
                          handleQuickCreateCatalogExerciseForWa(
                            setWaNewRoutineActions,
                            slotKey,
                            draft
                          )
                        }
                      />
                    ) : (
                      newRoutineWaText.trim() && (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs font-semibold text-amber-200">
                          Aún no se detectan ejercicios claros. Escribe una línea por ejercicio (ej. `Press banca 4x10`).
                        </div>
                      )
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {newRoutineManualDays.map((d, dIdx) => (
                          <button
                            key={`man-day-${dIdx}`}
                            type="button"
                            onClick={() => setNewRoutineManualActiveDayIdx(dIdx)}
                            className={`rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                              newRoutineManualActiveDayIdx === dIdx
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-zinc-900 text-zinc-300 border border-white/[0.08]'
                            }`}
                          >
                            {d.label} ({d.exercises.length})
                          </button>
                        ))}
                      </div>
                      {newRoutineManualDays.length < 7 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx = newRoutineManualDays.length + 1;
                            setNewRoutineManualDays((prev) => [
                              ...prev,
                              {
                                dayIndex: nextIdx,
                                label: `Día ${nextIdx}`,
                                focus: `Día ${nextIdx}`,
                                exercises: [],
                              },
                            ]);
                            setNewRoutineManualActiveDayIdx(nextIdx - 1);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> Agregar día
                        </button>
                      )}
                    </div>

                    {activeManualDay && (
                      <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/75 p-3 space-y-2.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={activeManualDay.focus || ''}
                            onChange={(e) =>
                              setNewRoutineManualDays((prev) =>
                                prev.map((d, idx) =>
                                  idx === newRoutineManualActiveDayIdx
                                    ? { ...d, focus: e.target.value }
                                    : d
                                )
                              )
                            }
                            placeholder="Enfoque del día (ej. Espalda y Bíceps)"
                            className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs text-white"
                          />
                          {newRoutineManualDays.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewRoutineManualDays((prev) =>
                                  prev
                                    .filter((_, idx) => idx !== newRoutineManualActiveDayIdx)
                                    .map((d, idx) => ({
                                      ...d,
                                      dayIndex: idx + 1,
                                      label: `Día ${idx + 1}`,
                                    }))
                                );
                                setNewRoutineManualActiveDayIdx((idx) => Math.max(0, idx - 1));
                              }}
                              className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 cursor-pointer"
                            >
                              Quitar día
                            </button>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          {activeManualDay.exercises.map((ex, eIdx) => (
                            <div
                              key={ex.uid || eIdx}
                              className="rounded-xl border border-white/[0.07] bg-zinc-900/90 p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-white break-words">
                                  {eIdx + 1}. {ex.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNewRoutineManualDays((prev) =>
                                      prev.map((d, idx) =>
                                        idx === newRoutineManualActiveDayIdx
                                          ? {
                                              ...d,
                                              exercises: d.exercises.filter(
                                                (_, i) => i !== eIdx
                                              ),
                                            }
                                          : d
                                      )
                                    )
                                  }
                                  className="text-rose-400 hover:text-rose-200 cursor-pointer"
                                  aria-label="Quitar ejercicio"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-2 text-[11px]">
                                <input
                                  type="number"
                                  min={1}
                                  max={12}
                                  value={ex.series || 4}
                                  onChange={(e) => {
                                    const val = Math.max(1, Number(e.target.value) || 4);
                                    setNewRoutineManualDays((prev) =>
                                      prev.map((d, idx) =>
                                        idx === newRoutineManualActiveDayIdx
                                          ? {
                                              ...d,
                                              exercises: d.exercises.map((item, i) =>
                                                i === eIdx
                                                  ? { ...item, series: val, sets: String(val) }
                                                  : item
                                              ),
                                            }
                                          : d
                                      )
                                    );
                                  }}
                                  className="rounded-lg border border-white/[0.08] bg-zinc-950 px-2 py-1 text-white"
                                  placeholder="Series"
                                />
                                <input
                                  type="text"
                                  value={ex.reps || ''}
                                  onChange={(e) =>
                                    setNewRoutineManualDays((prev) =>
                                      prev.map((d, idx) =>
                                        idx === newRoutineManualActiveDayIdx
                                          ? {
                                              ...d,
                                              exercises: d.exercises.map((item, i) =>
                                                i === eIdx
                                                  ? { ...item, reps: e.target.value }
                                                  : item
                                              ),
                                            }
                                          : d
                                      )
                                    )
                                  }
                                  className="rounded-lg border border-white/[0.08] bg-zinc-950 px-2 py-1 text-white"
                                  placeholder="Reps"
                                />
                                <input
                                  type="number"
                                  min={15}
                                  max={300}
                                  step={15}
                                  value={ex.rest_seconds || 75}
                                  onChange={(e) => {
                                    const val = Math.max(15, Number(e.target.value) || 75);
                                    setNewRoutineManualDays((prev) =>
                                      prev.map((d, idx) =>
                                        idx === newRoutineManualActiveDayIdx
                                          ? {
                                              ...d,
                                              exercises: d.exercises.map((item, i) =>
                                                i === eIdx
                                                  ? {
                                                      ...item,
                                                      rest_seconds: val,
                                                      rest: `${val}s`,
                                                    }
                                                  : item
                                              ),
                                            }
                                          : d
                                      )
                                    );
                                  }}
                                  className="rounded-lg border border-white/[0.08] bg-zinc-950 px-2 py-1 text-white"
                                  placeholder="Desc (s)"
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-1.5 pt-1">
                          <input
                            type="search"
                            value={newRoutineManualExSearch}
                            onChange={(e) => setNewRoutineManualExSearch(e.target.value)}
                            placeholder="+ Buscar ejercicio del catálogo para agregar..."
                            className="w-full rounded-xl border border-white/[0.08] bg-zinc-900 px-3 py-2 text-xs text-white"
                          />
                          {manualCatalogResults.length > 0 && (
                            <div className="max-h-36 overflow-y-auto space-y-1">
                              {manualCatalogResults.map((ex) => (
                                <button
                                  key={`man-add-${ex.id}`}
                                  type="button"
                                  onClick={() => {
                                    setNewRoutineManualDays((prev) =>
                                      prev.map((d, idx) =>
                                        idx === newRoutineManualActiveDayIdx
                                          ? {
                                              ...d,
                                              exercises: [
                                                ...d.exercises,
                                                {
                                                  uid: `MAN-EX-${Date.now()}-${ex.id}`,
                                                  id: String(ex.id),
                                                  name: ex.name,
                                                  ejercicio: ex.name,
                                                  muscle_group: ex.muscle_group,
                                                  category: ex.muscle_group,
                                                  equipment_type: ex.equipment_type || 'Máquina',
                                                  machine_name: ex.machine_name || '',
                                                  series: 4,
                                                  sets: '4',
                                                  reps: '10-12',
                                                  rest_seconds: 75,
                                                  rest: '75s',
                                                },
                                              ],
                                            }
                                          : d
                                      )
                                    );
                                    setNewRoutineManualExSearch('');
                                  }}
                                  className="w-full text-left rounded-lg border border-white/[0.06] bg-zinc-900 px-3 py-1.5 text-xs text-white hover:border-[#DC2626] flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="font-semibold">+ {ex.name}</span>
                                  <span className="text-[10px] text-zinc-400 shrink-0">
                                    {ex.muscle_group} · {ex.equipment_type}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.08] bg-[#0E0E12]/95 backdrop-blur-md px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSavingNewRoutine}
                  onClick={() => setNewRoutineModalOpen(false)}
                  className="flex-1 rounded-xl border border-white/[0.1] bg-zinc-900 py-2.5 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={
                    isSavingNewRoutine ||
                    (newRoutineMode === 'whatsapp' && waNewRoutineStats.unresolved > 0)
                  }
                  className="flex-[1.6] rounded-xl bg-[#DC2626] hover:bg-red-700 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:cursor-not-allowed py-2.5 px-3 text-xs font-black text-white cursor-pointer"
                >
                  {isSavingNewRoutine
                    ? 'Guardando...'
                    : newRoutineMode === 'whatsapp' && waNewRoutineStats.unresolved > 0
                    ? `Resuelve ${waNewRoutineStats.unresolved} ejercicio(s) sin validar para guardar`
                    : newRoutineTargetKind === 'template'
                    ? 'Crear plantilla en la nube'
                    : 'Asignar rutina al socio'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Navegación inferior Mobile-First (6 pestañas SaaS con resorte Framer Motion) */}
      <nav
        aria-label="Navegación Super Admin"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#08080B]/92 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-5xl mx-auto px-1.5 py-1.5 grid grid-cols-6 gap-0.5">
          {[
            { id: 'gyms', label: 'Gyms', icon: Building2, badge: gymAttentionCount },
            { id: 'users', label: 'Usuarios', icon: Users, badge: 0 },
            { id: 'routines', label: 'Rutinas', icon: Dumbbell, badge: 0 },
            { id: 'wall', label: 'Muro', icon: Megaphone, badge: 0 },
            { id: 'seasons', label: 'Premios', icon: Trophy, badge: 0 },
            { id: 'support', label: 'Soporte', icon: LifeBuoy, badge: openTicketsCount },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl text-[10px] font-extrabold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sa-nav-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-2xl bg-[#DC2626]/18 border border-[#DC2626]/45 shadow-[0_0_20px_rgba(220,38,38,0.22)]"
                  />
                )}
                <Icon
                  className={`relative z-10 h-4 w-4 ${active ? 'text-[#EF4444]' : ''}`}
                />
                <span className="relative z-10">{tab.label}</span>
                {tab.badge > 0 && (
                  <span className="absolute -top-0.5 right-1.5 sm:right-3 z-20 rounded-full bg-[#DC2626] px-1.5 min-w-[16px] text-center text-[9px] font-black text-white tabular-nums shadow">
                    {tab.badge}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </nav>
      </div>
    </MotionConfig>
  );
}

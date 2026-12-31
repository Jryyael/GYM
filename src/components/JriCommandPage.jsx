import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  Inbox,
  KeyRound,
  Lock,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { auditGymScopedMetrics } from '../services/gymApi';
import {
  fetchAllGymsForSuperAdminFromCloud,
  getSyncEngineStatus,
  updateGymStatusAndExpiryInCloud,
  updateSupportTicketReplyInCloud,
  upsertGymMasterToCloud,
} from '../services/syncEngine';
import { toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';
import { buildGymTenantLinks, getSuperAdminPin } from '../utils/tenantRouting';
import JsoLogo from './JsoLogo';

const JRI_SESSION_KEY = 'jso_jri_command_unlocked_v2';

const MEXICAN_STATES = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas',
  'Chihuahua', 'CDMX', 'Coahuila', 'Colima', 'Durango', 'Estado de México',
  'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos',
  'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo',
  'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala',
  'Veracruz', 'Yucatán', 'Zacatecas',
];

function loadInitialMasterUnlock(forceUnlocked = false) {
  if (forceUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(JRI_SESSION_KEY) === '1';
    }
  } catch {
    // ignore SSR / storage limits
  }
  return false;
}

export default function JriCommandPage({
  gymState,
  onCreateMasterGym,
  onToggleGymStatus,
  onUpdateGymStatusAndExpiry,
  onResolveRequest,
  onAddIncomingRequest,
  onSyncAllCloud,
  onExitToPublicLogin,
  initialUnlocked = false,
}) {
  const [unlocked, setUnlocked] = useState(() => loadInitialMasterUnlock(initialUnlocked));
  const [masterIdInput, setMasterIdInput] = useState('Jeremy · Admin Supremo J$O');
  const [pinInput, setPinInput] = useState('');
  const [lockError, setLockError] = useState('');

  const [activeTab, setActiveTab] = useState('gyms'); // 'gyms' | 'tickets' | 'requests' | 'audit'
  const [selectedAuditGymId, setSelectedAuditGymId] = useState(
    () => gymState?.gyms?.[0]?.gym_id || gymState?.gymConfig?.gym_id || 'gym-centro-01'
  );
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  // Nube SaaS Multi-Tenant live state
  const [cloudGyms, setCloudGyms] = useState([]);
  const [cloudMemberCounts, setCloudMemberCounts] = useState({});
  const [cloudTotalMembers, setCloudTotalMembers] = useState(null);
  const [supportTickets, setSupportTickets] = useState(() =>
    Array.isArray(gymState?.supportTickets) ? gymState.supportTickets : []
  );
  const [ticketFilter, setTicketFilter] = useState('Todos'); // 'Todos' | 'Abierto' | 'En proceso' | 'Resuelto'
  const [ticketReplies, setTicketReplies] = useState({});
  const [ticketStatuses, setTicketStatuses] = useState({});
  const [savingTicketId, setSavingTicketId] = useState('');

  // Form Alta Privada de Gimnasio (1 clic)
  const [nombreGym, setNombreGym] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [estadoRep, setEstadoRep] = useState('Oaxaca');
  const [duenoNombre, setDuenoNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('Pro Mensual');
  const [initialStatus, setInitialStatus] = useState('active');
  const [vigenciaISO, setVigenciaISO] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return toISODate(d);
  });
  const [lastCreatedLinks, setLastCreatedLinks] = useState(null);
  const [copiedLinkKey, setCopiedLinkKey] = useState('');
  const [expiryDrafts, setExpiryDrafts] = useState({});
  const [statusDrafts, setStatusDrafts] = useState({});

  // Form Solicitud Entrante
  const [showNewReqForm, setShowNewReqForm] = useState(false);
  const [reqGymName, setReqGymName] = useState('');
  const [reqCiudad, setReqCiudad] = useState('');
  const [reqDueno, setReqDueno] = useState('');
  const [reqTel, setReqTel] = useState('');
  const [reqPlan, setReqPlan] = useState('Pro Mensual');

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const loadCloudRegistry = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await fetchAllGymsForSuperAdminFromCloud();
      if (res?.gyms?.length) {
        setCloudGyms(res.gyms);
      }
      if (res?.memberCountsByGym) {
        setCloudMemberCounts(res.memberCountsByGym);
      }
      if (typeof res?.totalMembersCount === 'number' && res.totalMembersCount > 0) {
        setCloudTotalMembers(res.totalMembersCount);
      }
      if (Array.isArray(res?.tickets)) {
        setSupportTickets(res.tickets);
      }
      return res;
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (unlocked) {
      loadCloudRegistry().catch(() => {});
    }
  }, [unlocked, loadCloudRegistry]);

  // Fusionar gimnasios locales + Supabase sin duplicados
  const gyms = useMemo(() => {
    const map = new Map();
    const localList = Array.isArray(gymState?.gyms) ? gymState.gyms : [];
    localList.forEach((g) => {
      if (g?.gym_id) map.set(g.gym_id, g);
    });
    cloudGyms.forEach((cg) => {
      if (cg?.gym_id) {
        const prev = map.get(cg.gym_id) || {};
        map.set(cg.gym_id, { ...prev, ...cg });
      }
    });
    return Array.from(map.values());
  }, [gymState?.gyms, cloudGyms]);

  const gymRequests = Array.isArray(gymState?.gymRequests) ? gymState.gymRequests : [];
  const pendingRequests = useMemo(
    () => gymRequests.filter((r) => r.estado === 'pendiente'),
    [gymRequests]
  );

  const pendingTicketsCount = useMemo(
    () => supportTickets.filter((t) => t.status !== 'Resuelto').length,
    [supportTickets]
  );

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'Todos') return supportTickets;
    return supportTickets.filter((t) => t.status === ticketFilter);
  }, [supportTickets, ticketFilter]);

  const gymAuditsMap = useMemo(() => {
    const map = new Map();
    gyms.forEach((g) => {
      map.set(g.gym_id, auditGymScopedMetrics(gymState, g.gym_id));
    });
    return map;
  }, [gymState, gyms]);

  const globalKpis = useMemo(() => {
    let activeGymsCount = 0;
    let trialGymsCount = 0;
    let suspendedGymsCount = 0;
    gyms.forEach((g) => {
      const isSusp = g.status === 'suspended' || g.activo === false || Boolean(g.suspended);
      if (isSusp) suspendedGymsCount += 1;
      else if (g.status === 'trial') trialGymsCount += 1;
      else activeGymsCount += 1;
    });
    let localMembers = 0;
    let totalRevenue = 0;
    gymAuditsMap.forEach((audit) => {
      localMembers += audit.members.length;
      totalRevenue += audit.totalRevenueMXN;
    });
    return {
      totalGyms: gyms.length,
      activeGymsCount,
      trialGymsCount,
      suspendedGymsCount,
      pendingRequestsCount: pendingRequests.length,
      pendingTicketsCount,
      totalMembers: cloudTotalMembers !== null ? Math.max(cloudTotalMembers, localMembers) : localMembers,
      totalRevenue,
    };
  }, [gyms, gymAuditsMap, pendingRequests.length, pendingTicketsCount, cloudTotalMembers]);

  const syncStatus = getSyncEngineStatus();
  const activeAudit =
    gymAuditsMap.get(selectedAuditGymId) ||
    auditGymScopedMetrics(gymState, selectedAuditGymId);

  const copyText = async (text, key) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedLinkKey(key);
      setTimeout(() => setCopiedLinkKey(''), 1800);
    } catch {
      setFeedback(`Enlace listo: ${text}`);
    }
  };

  const handleUnlockMaster = (e) => {
    e.preventDefault();
    setLockError('');
    const cleanCred = String(masterIdInput || '').trim();
    const cleanPin = String(pinInput || '').replace(/\D/g, '').trim();
    if (cleanCred.length < 2) {
      setLockError('Ingresa tu credencial maestra.');
      return;
    }
    if (cleanPin !== getSuperAdminPin()) {
      setLockError('PIN Maestro incorrecto.');
      return;
    }
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(JRI_SESSION_KEY, '1');
      }
    } catch {
      // ignore storage failure
    }
    setUnlocked(true);
    setPinInput('');
  };

  const handleLockMaster = () => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(JRI_SESSION_KEY);
      }
    } catch {
      // ignore
    }
    setUnlocked(false);
    setPinInput('');
  };

  const handleCreateGymSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await onCreateMasterGym?.({
        nombreGym,
        ciudad,
        estadoRep,
        duenoNombre,
        telefono,
        email,
        plan,
        status: initialStatus,
        vigenciaISO,
      });
      if (res?.gym) {
        await upsertGymMasterToCloud(res.gym).catch(() => {});
        setCloudGyms((prev) => [res.gym, ...prev.filter((x) => x.gym_id !== res.gym.gym_id)]);
        setSelectedAuditGymId(res.gym.gym_id);
        const links = buildGymTenantLinks(res.gym.slug || res.gym.gym_id, currentOrigin);
        setLastCreatedLinks({
          nombreGym: res.gym.nombreGym,
          slug: res.gym.slug || res.gym.gym_id,
          telefono: res.gym.telefono,
          ...links,
        });
      }
      setNombreGym('');
      setCiudad('');
      setDuenoNombre('');
      setTelefono('');
      setEmail('');
      setFeedback(res?.message || 'Gimnasio creado y listo para operar.');
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo dar de alta el gimnasio.');
    }
  };

  const handleSaveGymStatusAndExpiry = async (gym) => {
    setErrorMsg('');
    setFeedback('');
    const nextStatus =
      statusDrafts[gym.gym_id] ||
      (gym.status === 'suspended' || gym.suspended || gym.activo === false
        ? 'suspended'
        : gym.status === 'trial'
        ? 'trial'
        : 'active');
    const nextExpiry = expiryDrafts[gym.gym_id] ?? gym.vigenciaISO ?? '';

    if (onUpdateGymStatusAndExpiry) {
      onUpdateGymStatusAndExpiry({ gymId: gym.gym_id, status: nextStatus, vigenciaISO: nextExpiry });
    } else if (nextStatus === 'suspended' !== Boolean(gym.suspended || gym.activo === false)) {
      onToggleGymStatus?.(gym.gym_id);
    }

    setCloudGyms((prev) =>
      prev.map((x) =>
        x.gym_id === gym.gym_id
          ? {
              ...x,
              status: nextStatus,
              activo: nextStatus !== 'suspended',
              suspended: nextStatus === 'suspended',
              vigenciaISO: nextExpiry,
            }
          : x
      )
    );
    const cloudRes = await updateGymStatusAndExpiryInCloud({
      gymId: gym.gym_id,
      status: nextStatus,
      vigenciaISO: nextExpiry,
    });
    setFeedback(
      cloudRes.ok
        ? `Estado de ${gym.nombreGym} guardado (${nextStatus === 'trial' ? 'Prueba' : nextStatus === 'suspended' ? 'Suspendido' : 'Activo'}).`
        : `${gym.nombreGym} actualizado localmente (${cloudRes.message}).`
    );
  };

  const handleReplyTicket = async (ticket) => {
    setSavingTicketId(ticket.id);
    setErrorMsg('');
    setFeedback('');
    try {
      const nextStatus = ticketStatuses[ticket.id] || ticket.status || 'Resuelto';
      const replyText = ticketReplies[ticket.id] ?? ticket.admin_reply ?? '';
      const res = await updateSupportTicketReplyInCloud({
        ticketId: ticket.id,
        status: nextStatus,
        adminReply: replyText,
      });
      setSupportTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? { ...t, status: nextStatus, admin_reply: replyText, updated_at: new Date().toISOString() }
            : t
        )
      );
      setFeedback(res.ok ? `Ticket ${ticket.id} actualizado.` : res.message);
    } finally {
      setSavingTicketId('');
    }
  };

  const handleAddReqSubmit = (e) => {
    e.preventDefault();
    if (!reqGymName.trim() || !reqDueno.trim()) return;
    onAddIncomingRequest?.({
      id: `REQ-${Date.now().toString().slice(-4)}`,
      nombreGym: reqGymName.trim(),
      ciudad: reqCiudad.trim(),
      duenoNombre: reqDueno.trim(),
      telefono: reqTel.trim(),
      plan: reqPlan,
      estado: 'pendiente',
      createdAt: toISODate(),
    });
    setReqGymName('');
    setReqCiudad('');
    setReqDueno('');
    setReqTel('');
    setShowNewReqForm(false);
    setFeedback('Solicitud agregada a la bandeja.');
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen w-full bg-[#09090B] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <JsoLogo size="lg" src="/icon-superadmin.png" showWordmark subtitle="Admin Supremo J$O · Dominio Dedicado" lightText />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Consola Privada del Fundador · SaaS Multi-Tenant
            </div>
            <h1 className="text-xl font-black tracking-tight">Desbloquear JRI Command</h1>
          </div>

          {lockError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 text-xs font-semibold text-red-300 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{lockError}</span>
            </div>
          )}

          <form onSubmit={handleUnlockMaster} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                Credencial Maestra
              </label>
              <input
                type="text"
                value={masterIdInput}
                onChange={(e) => setMasterIdInput(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-1.5">
                PIN Maestro (Admin Supremo)
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-3.5 py-2.5 text-lg font-mono tracking-widest text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 transition cursor-pointer"
            >
              <Unlock className="h-4 w-4" />
              Entrar a Admin Supremo
            </button>
          </form>

          {onExitToPublicLogin && (
            <div className="pt-2 border-t border-zinc-900 text-center">
              <button
                type="button"
                onClick={onExitToPublicLogin}
                className="text-xs font-semibold text-zinc-500 hover:text-white cursor-pointer"
              >
                Volver al inicio
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#F8F9FA] text-[#0A0A0A] flex flex-col">
      {/* Top Bar */}
      <header className="bg-neutral-950 text-white border-b border-zinc-800 px-4 sm:px-6 py-3.5">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <JsoLogo size="sm" src="/icon-superadmin.png" showWordmark subtitle="Admin Supremo J$O · Control SaaS México" lightText />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                syncStatus.cloudConnected
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300'
              }`}
            >
              {syncStatus.cloudConnected ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span>
                {syncStatus.cloudConfigured
                  ? syncStatus.cloudConnected
                    ? 'Supabase Multi-Tenant Activo'
                    : 'Local + Cola Sync'
                  : `Local Híbrido (${syncStatus.pendingCount} cola)`}
              </span>
            </span>

            <button
              type="button"
              disabled={isSyncing}
              onClick={async () => {
                setIsSyncing(true);
                try {
                  await onSyncAllCloud?.();
                  const cloudRes = await loadCloudRegistry();
                  setFeedback(cloudRes?.message || 'Red Multi-Tenant sincronizada.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Actualizar Red
            </button>

            <button
              type="button"
              onClick={handleLockMaster}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-700 cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              Bloquear
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* 1. KPIs Globales en Tiempo Real */}
        <section aria-label="KPIs Globales de la Red J$O" className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Gimnasios Activos</span>
              <Building2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-neutral-950">
              {globalKpis.activeGymsCount}{' '}
              <span className="text-sm font-bold text-neutral-400">/ {globalKpis.totalGyms}</span>
            </div>
            <div className="text-[11px] font-semibold text-neutral-600 mt-1">
              Prueba: {globalKpis.trialGymsCount} · Suspendidos: {globalKpis.suspendedGymsCount}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Socios en toda la Red</span>
              <Users className="h-4 w-4 text-neutral-700" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-neutral-950">
              {globalKpis.totalMembers}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1">Total plataforma</div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Tickets Pendientes</span>
              <MessageSquare className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-amber-700">
              {globalKpis.pendingTicketsCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1">Reportes / Sugerencias</div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Solicitudes Pendientes</span>
              <Inbox className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-indigo-700">
              {globalKpis.pendingRequestsCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1">Por aprobar</div>
          </div>

          <div className="rounded-2xl border border-neutral-950 bg-neutral-950 text-white p-4 col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-400">
              <span>Ingresos Acumulados Red</span>
              <CreditCard className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-emerald-400">
              {formatMXN(globalKpis.totalRevenue)}
            </div>
          </div>
        </section>

        {feedback && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-800 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Sub-navegación */}
        <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-neutral-200 bg-white p-2">
          {[
            { id: 'gyms', label: `Alta y Gimnasios (${gyms.length})`, icon: Building2 },
            { id: 'tickets', label: `Reportes y Sugerencias (${supportTickets.length})`, icon: MessageSquare },
            { id: 'requests', label: `Solicitudes (${pendingRequests.length})`, icon: Inbox },
            { id: 'audit', label: 'Auditoría por Gimnasio', icon: Eye },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold transition-all duration-200 active:scale-95 cursor-pointer ${
                  isActive
                    ? 'bg-neutral-950 text-white shadow-xs'
                    : 'bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div key={activeTab} className="animate-bh-tab">
        {/* TAB 1: ALTA RÁPIDA EN 1 CLIC Y CONTROL DE GIMNASIOS */}
        {activeTab === 'gyms' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Alta Rápida de Nuevo Gimnasio (1 Clic)
                </h2>
                <p className="text-xs text-neutral-500">
                  Crea el gimnasio con identificador único y genera al instante sus 2 enlaces listos para WhatsApp.
                </p>
              </div>

              <form onSubmit={handleCreateGymSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-neutral-700 mb-1">
                    Nombre del Gimnasio *
                  </label>
                  <input
                    type="text"
                    required
                    value={nombreGym}
                    onChange={(e) => setNombreGym(e.target.value)}
                    placeholder="Ej. Iron House Oaxaca"
                    className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Ciudad</label>
                    <input
                      type="text"
                      value={ciudad}
                      onChange={(e) => setCiudad(e.target.value)}
                      placeholder="Ej. Guadalajara"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Estado (México)</label>
                    <select
                      value={estadoRep}
                      onChange={(e) => setEstadoRep(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950"
                    >
                      {MEXICAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Nombre del Dueño *</label>
                    <input
                      type="text"
                      required
                      value={duenoNombre}
                      onChange={(e) => setDuenoNombre(e.target.value)}
                      placeholder="Nombre completo"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">WhatsApp</label>
                    <input
                      type="tel"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="5512345678"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm font-mono text-neutral-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Plan</label>
                    <select
                      value={plan}
                      onChange={(e) => setPlan(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                    >
                      <option value="Básico">Básico</option>
                      <option value="Pro Mensual">Pro Mensual</option>
                      <option value="Multi-Sucursal">Multi-Sucursal</option>
                      <option value="Master">Master</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Estado inicial</label>
                    <select
                      value={initialStatus}
                      onChange={(e) => setInitialStatus(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                    >
                      <option value="active">Activo</option>
                      <option value="trial">Prueba</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Fecha de corte</label>
                    <input
                      type="date"
                      value={vigenciaISO}
                      onChange={(e) => setVigenciaISO(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 px-2 py-2 text-xs font-mono text-neutral-950"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Crear Gimnasio y Generar Enlaces
                </button>
              </form>

              {lastCreatedLinks && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 space-y-2.5">
                  <div className="text-xs font-extrabold text-emerald-950">
                    ✅ Enlaces listos para {lastCreatedLinks.nombreGym}
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="rounded-lg bg-white border border-emerald-200 p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-600">Admin / Recepción:</div>
                        <div className="font-mono font-bold text-neutral-950 truncate">
                          {lastCreatedLinks.adminUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(lastCreatedLinks.adminUrl, 'new-admin')}
                        className="shrink-0 rounded-lg bg-neutral-950 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        {copiedLinkKey === 'new-admin' ? '¡Copiado!' : 'Copiar'}
                      </button>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-600">Portal Móvil Socios:</div>
                        <div className="font-mono font-bold text-neutral-950 truncate">
                          {lastCreatedLinks.portalUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(lastCreatedLinks.portalUrl, 'new-portal')}
                        className="shrink-0 rounded-lg bg-neutral-950 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        {copiedLinkKey === 'new-portal' ? '¡Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const msg = `¡Bienvenido a J$O, ${lastCreatedLinks.nombreGym}!\n\nPanel Admin / Recepción:\n${lastCreatedLinks.adminUrl}\n\nPortal Móvil Socios:\n${lastCreatedLinks.portalUrl}`;
                      copyText(msg, 'new-wa');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedLinkKey === 'new-wa' ? 'Mensaje WhatsApp copiado ✓' : 'Copiar mensaje completo para WhatsApp'}
                  </button>
                </div>
              )}
            </section>

            <section className="lg:col-span-7 rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-neutral-950">
                  Red de Gimnasios Multi-Tenant ({gyms.length})
                </h2>
                <span className="text-[11px] font-semibold text-neutral-500">
                  Control en vivo de estado, vigencia y enlaces
                </span>
              </div>

              <div className="space-y-3">
                {gyms.map((g) => {
                  const currentStatus =
                    statusDrafts[g.gym_id] ||
                    (g.status === 'suspended' || g.activo === false || Boolean(g.suspended)
                      ? 'suspended'
                      : g.status === 'trial'
                      ? 'trial'
                      : 'active');
                  const isSuspended = currentStatus === 'suspended';
                  const isTrial = currentStatus === 'trial';
                  const audit = gymAuditsMap.get(g.gym_id);
                  const slug = g.slug || g.gym_id;
                  const links = buildGymTenantLinks(slug, currentOrigin);
                  const memberCount =
                    cloudMemberCounts[g.gym_id] ??
                    (g.gym_id === 'gym-centro-01' ? cloudMemberCounts.default : undefined) ??
                    audit?.members.length ??
                    0;

                  return (
                    <div
                      key={g.gym_id}
                      className={`rounded-xl border p-4 space-y-3 ${
                        isSuspended
                          ? 'border-red-200 bg-red-50/50'
                          : isTrial
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-neutral-200 bg-neutral-50'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-neutral-950">
                              {g.nombreGym}
                            </span>
                            <span className="rounded-md bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-mono font-bold text-neutral-600">
                              slug: {slug}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                isSuspended
                                  ? 'bg-red-600 text-white'
                                  : isTrial
                                  ? 'bg-amber-500 text-neutral-950'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              {isSuspended ? 'Suspendido' : isTrial ? 'Prueba' : 'Activo'}
                            </span>
                          </div>
                          <div className="text-xs text-neutral-600">
                            {g.ciudad || 'Sin ciudad'}{g.estadoRep ? `, ${g.estadoRep}` : ''} · Dueño:{' '}
                            {g.duenoNombre || 'Admin'} · WhatsApp: {g.telefono || g.whatsappNumero || '—'} · Plan: {g.plan || 'Pro'}
                          </div>
                          <div className="text-[11px] font-mono font-bold text-neutral-700">
                            Socios: {memberCount} · Ventas: {formatMXN(audit?.totalRevenueMXN ?? 0)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`Estado de ${g.nombreGym}`}
                            value={currentStatus}
                            onChange={(e) =>
                              setStatusDrafts((prev) => ({ ...prev, [g.gym_id]: e.target.value }))
                            }
                            className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-bold text-neutral-950"
                          >
                            <option value="active">Activo</option>
                            <option value="trial">Prueba</option>
                            <option value="suspended">Suspendido</option>
                          </select>
                          <input
                            type="date"
                            aria-label={`Fecha de corte de ${g.nombreGym}`}
                            value={expiryDrafts[g.gym_id] ?? g.vigenciaISO ?? ''}
                            onChange={(e) =>
                              setExpiryDrafts((prev) => ({ ...prev, [g.gym_id]: e.target.value }))
                            }
                            className="rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveGymStatusAndExpiry(g)}
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAuditGymId(g.gym_id);
                              setActiveTab('audit');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Auditar
                          </button>
                        </div>
                      </div>

                      {/* 2 enlaces listos para copiar */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1 border-t border-neutral-200/70">
                        <div className="rounded-lg bg-white border border-neutral-200 px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-neutral-700">
                            <strong className="font-sans text-neutral-950">Admin:</strong> {links.adminUrl}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(links.adminUrl, `adm-${g.gym_id}`)}
                            className="shrink-0 text-indigo-700 font-bold hover:underline cursor-pointer"
                          >
                            {copiedLinkKey === `adm-${g.gym_id}` ? '✓' : 'Copiar'}
                          </button>
                        </div>
                        <div className="rounded-lg bg-white border border-neutral-200 px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-neutral-700">
                            <strong className="font-sans text-neutral-950">Socios:</strong> {links.portalUrl}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(links.portalUrl, `mem-${g.gym_id}`)}
                            className="shrink-0 text-emerald-700 font-bold hover:underline cursor-pointer"
                          >
                            {copiedLinkKey === `mem-${g.gym_id}` ? '✓' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: BANDEJA DE REPORTES Y SUGERENCIAS (public.support_tickets) */}
        {activeTab === 'tickets' && (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Bandeja de Reportes y Sugerencias ({filteredTickets.length})
                </h2>
                <p className="text-xs text-neutral-500">
                  Tickets enviados en tiempo real desde cualquier gimnasio.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['Todos', 'Abierto', 'En proceso', 'Resuelto'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTicketFilter(st)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                      ticketFilter === st
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-500">
                No hay tickets en estado «{ticketFilter}».
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTickets.map((ticket) => {
                  const statusVal = ticketStatuses[ticket.id] || ticket.status || 'Abierto';
                  const replyVal = ticketReplies[ticket.id] ?? ticket.admin_reply ?? '';
                  return (
                    <div
                      key={ticket.id}
                      className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-neutral-950">
                              {ticket.title}
                            </span>
                            <span className="rounded-md bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-mono font-bold text-neutral-600">
                              {ticket.gym_name} ({ticket.gym_id})
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                ticket.status === 'Resuelto'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ticket.status === 'En proceso'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {ticket.status}
                            </span>
                          </div>
                          <div className="text-xs text-neutral-700">{ticket.message}</div>
                          <div className="text-[11px] font-mono text-neutral-500">
                            Tipo: {ticket.category} · Ruta: {ticket.route || '/admin'} ·{' '}
                            {ticket.created_at ? ticket.created_at.slice(0, 16).replace('T', ' ') : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-neutral-200">
                        <select
                          aria-label={`Estado ticket ${ticket.id}`}
                          value={statusVal}
                          onChange={(e) =>
                            setTicketStatuses((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                          }
                          className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-bold text-neutral-950"
                        >
                          <option value="Abierto">Abierto</option>
                          <option value="En proceso">En proceso</option>
                          <option value="Resuelto">Resuelto</option>
                        </select>
                        <input
                          type="text"
                          value={replyVal}
                          onChange={(e) =>
                            setTicketReplies((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                          }
                          placeholder="Escribe una respuesta directa para el dueño del gimnasio..."
                          className="flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-950"
                        />
                        <button
                          type="button"
                          disabled={savingTicketId === ticket.id}
                          onClick={() => handleReplyTicket(ticket)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-bold text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {savingTicketId === ticket.id ? 'Guardando...' : 'Responder'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: BANDEJA DE SOLICITUDES */}
        {activeTab === 'requests' && (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Bandeja de Solicitudes Entrantes ({gymRequests.length})
                </h2>
                <p className="text-xs text-neutral-500">
                  Aprueba para crear automáticamente su `gym_id`, slug, administrador y base aislada.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewReqForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Registrar Solicitud
              </button>
            </div>

            {showNewReqForm && (
              <form
                onSubmit={handleAddReqSubmit}
                className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs"
              >
                <div>
                  <label className="block font-bold mb-1">Gimnasio *</label>
                  <input
                    type="text"
                    required
                    value={reqGymName}
                    onChange={(e) => setReqGymName(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Ciudad</label>
                  <input
                    type="text"
                    value={reqCiudad}
                    onChange={(e) => setReqCiudad(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Dueño *</label>
                  <input
                    type="text"
                    required
                    value={reqDueno}
                    onChange={(e) => setReqDueno(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={reqTel}
                    onChange={(e) => setReqTel(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5"
                  />
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={reqPlan}
                    onChange={(e) => setReqPlan(e.target.value)}
                    className="flex-1 rounded-lg border border-neutral-300 bg-white px-2 py-1.5 font-semibold"
                  >
                    <option value="Pro Mensual">Pro Mensual</option>
                    <option value="Multi-Sucursal">Multi-Sucursal</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </form>
            )}

            {gymRequests.length === 0 ? (
              <p className="py-8 text-center text-xs text-neutral-400">
                No hay solicitudes registradas.
              </p>
            ) : (
              <div className="space-y-2.5">
                {gymRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-neutral-950">
                          {req.nombreGym}
                        </span>
                        <span className="font-mono text-[11px] text-neutral-500">{req.id}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            req.estado === 'aprobada'
                              ? 'bg-emerald-100 text-emerald-800'
                              : req.estado === 'rechazada'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {req.estado}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-600">
                        Dueño: <strong>{req.duenoNombre}</strong> · {req.ciudad || 'México'} · Tel:{' '}
                        {req.telefono || '—'} · Plan: {req.plan || 'Pro'}
                      </div>
                      {req.gymIdAsignado && (
                        <div className="text-[11px] font-mono font-bold text-emerald-700">
                          Base asignada: {req.gymIdAsignado}
                        </div>
                      )}
                    </div>

                    {req.estado === 'pendiente' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onResolveRequest?.({ requestId: req.id, action: 'approve' });
                            if (res?.gym) {
                              await upsertGymMasterToCloud(res.gym).catch(() => {});
                              setSelectedAuditGymId(res.gym.gym_id);
                            }
                            if (res?.message) setFeedback(res.message);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Aprobar y Crear Base de Datos
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = onResolveRequest?.({ requestId: req.id, action: 'reject' });
                            if (res?.message) setFeedback(res.message);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: AUDITORÍA AISLADA POR GIMNASIO */}
        {activeTab === 'audit' && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-neutral-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Auditoría Aislada: {activeAudit.gym.nombreGym}
                </h2>
                <p className="text-xs font-mono text-neutral-500">
                  gym_id: {activeAudit.gym.gym_id}
                </p>
              </div>
              <select
                aria-label="Seleccionar gimnasio a auditar"
                value={selectedAuditGymId}
                onChange={(e) => setSelectedAuditGymId(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-bold text-neutral-950"
              >
                {gyms.map((g) => (
                  <option key={g.gym_id} value={g.gym_id}>
                    {g.nombreGym} ({g.gym_id})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="text-[11px] font-bold uppercase text-neutral-500">Socios</div>
                <div className="font-mono text-xl font-black text-neutral-950 mt-1">
                  {cloudMemberCounts[activeAudit.gym.gym_id] ?? activeAudit.members.length}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold">
                  {activeAudit.activeMembersCount} activos · {activeAudit.expiredMembersCount} vencidos
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="text-[11px] font-bold uppercase text-neutral-500">Vendido Hoy</div>
                <div className="font-mono text-xl font-black text-emerald-700 mt-1">
                  {formatMXN(activeAudit.todaySalesMXN)}
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="text-[11px] font-bold uppercase text-neutral-500">Vendido en el Mes</div>
                <div className="font-mono text-xl font-black text-indigo-700 mt-1">
                  {formatMXN(activeAudit.monthSalesMXN)}
                </div>
              </div>
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="text-[11px] font-bold uppercase text-neutral-500">Productos en Catálogo</div>
                <div className="font-mono text-xl font-black text-neutral-950 mt-1">
                  {activeAudit.products.length}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-neutral-950">
                  <Users className="h-4 w-4 text-indigo-600" />
                  Socios locales en caché ({activeAudit.members.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 text-xs">
                  {activeAudit.members.length === 0 ? (
                    <p className="py-6 text-center text-neutral-400">Sin socios locales en esta sesión.</p>
                  ) : (
                    activeAudit.members.map((m) => (
                      <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-950">{m.nombre}</div>
                          <div className="text-[11px] text-neutral-500">
                            {m.tarifaHabitual || 'Mensualidad'} · Tel: {m.telefono || '—'}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-neutral-700">
                          Vence: {m.fechaVencimiento}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-neutral-950">
                  <Package className="h-4 w-4 text-emerald-600" />
                  Productos en Venta ({activeAudit.products.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 text-xs">
                  {activeAudit.products.length === 0 ? (
                    <p className="py-6 text-center text-neutral-400">Sin productos en inventario.</p>
                  ) : (
                    activeAudit.products.map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-950">{p.nombre}</div>
                          <div className="text-[11px] text-neutral-500">
                            {p.categoria || 'General'} · Stock: {p.stock} {p.unidad || 'u.'}
                          </div>
                        </div>
                        <span className="font-mono font-extrabold text-neutral-950">
                          {formatMXN(p.precioMXN)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
        </div>
      </main>

      <footer className="border-t border-neutral-200 bg-white py-3.5 px-4 text-center text-xs font-mono font-semibold text-neutral-500">
        Powered by J$O · Admin Supremo Multi-Tenant
      </footer>
    </div>
  );
}

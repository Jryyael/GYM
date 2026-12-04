import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  CreditCard,
  Eye,
  Inbox,
  KeyRound,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { auditGymScopedMetrics } from '../services/gymApi';
import { getSyncEngineStatus } from '../services/syncEngine';
import { toISODate } from '../utils/memberEnrich';
import { formatMXN } from '../utils/storage';
import JsoLogo from './JsoLogo';

const JRI_MASTER_PIN = '1010';
const JRI_SESSION_KEY = 'jso_jri_command_unlocked_v1';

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
  onResolveRequest,
  onAddIncomingRequest,
  onSyncAllCloud,
  onExitToPublicLogin,
  initialUnlocked = false,
}) {
  const [unlocked, setUnlocked] = useState(() => loadInitialMasterUnlock(initialUnlocked));
  const [masterIdInput, setMasterIdInput] = useState('Jeremy · Fundador J$O');
  const [pinInput, setPinInput] = useState('');
  const [lockError, setLockError] = useState('');

  const [activeTab, setActiveTab] = useState('gyms'); // 'gyms' | 'requests' | 'audit'
  const [selectedAuditGymId, setSelectedAuditGymId] = useState(
    () => gymState?.gyms?.[0]?.gym_id || gymState?.gymConfig?.gym_id || 'gym-centro-01'
  );
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);

  // Form Alta Privada de Gimnasio
  const [nombreGym, setNombreGym] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [duenoNombre, setDuenoNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('Pro Mensual');
  const [vigenciaISO, setVigenciaISO] = useState('');

  // Form Solicitud Entrante (Prueba/Manual)
  const [showNewReqForm, setShowNewReqForm] = useState(false);
  const [reqGymName, setReqGymName] = useState('');
  const [reqCiudad, setReqCiudad] = useState('');
  const [reqDueno, setReqDueno] = useState('');
  const [reqTel, setReqTel] = useState('');
  const [reqPlan, setReqPlan] = useState('Pro Mensual');

  const gyms = Array.isArray(gymState?.gyms) ? gymState.gyms : [];
  const gymRequests = Array.isArray(gymState?.gymRequests) ? gymState.gymRequests : [];
  const pendingRequests = useMemo(
    () => gymRequests.filter((r) => r.estado === 'pendiente'),
    [gymRequests]
  );

  const gymAuditsMap = useMemo(() => {
    const map = new Map();
    gyms.forEach((g) => {
      map.set(g.gym_id, auditGymScopedMetrics(gymState, g.gym_id));
    });
    return map;
  }, [gymState, gyms]);

  const globalKpis = useMemo(() => {
    const activeGymsCount = gyms.filter((g) => g.activo !== false && !g.suspended).length;
    let totalMembers = 0;
    let totalRevenue = 0;
    gymAuditsMap.forEach((audit) => {
      totalMembers += audit.members.length;
      totalRevenue += audit.totalRevenueMXN;
    });
    return {
      totalGyms: gyms.length,
      activeGymsCount,
      pendingRequestsCount: pendingRequests.length,
      totalMembers,
      totalRevenue,
    };
  }, [gyms, gymAuditsMap, pendingRequests.length]);

  const syncStatus = getSyncEngineStatus();
  const activeAudit =
    gymAuditsMap.get(selectedAuditGymId) ||
    auditGymScopedMetrics(gymState, selectedAuditGymId);

  const handleUnlockMaster = (e) => {
    e.preventDefault();
    setLockError('');
    const cleanCred = String(masterIdInput || '').trim();
    const cleanPin = String(pinInput || '').replace(/\D/g, '').trim();
    if (cleanCred.length < 2) {
      setLockError('Ingresa tu credencial maestra.');
      return;
    }
    if (cleanPin !== JRI_MASTER_PIN) {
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
        duenoNombre,
        telefono,
        email,
        plan,
        vigenciaISO,
      });
      if (res?.gym?.gym_id) {
        setSelectedAuditGymId(res.gym.gym_id);
      }
      setNombreGym('');
      setCiudad('');
      setDuenoNombre('');
      setTelefono('');
      setEmail('');
      setVigenciaISO('');
      setFeedback(res?.message || 'Gimnasio creado con base de datos aislada.');
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo dar de alta el gimnasio.');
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
            <JsoLogo size="lg" showWordmark subtitle="JRI Command · Acceso Maestro" lightText />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Consola Privada del Fundador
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
                PIN Maestro (4 dígitos)
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-10 pr-3.5 py-2.5 text-lg font-mono tracking-widest text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 transition cursor-pointer"
            >
              <Unlock className="h-4 w-4" />
              Entrar a JRI Command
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
            <JsoLogo size="sm" showWordmark subtitle="JRI Command · Consola Fundador" lightText />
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
                    ? 'Supabase Nube Activa'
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
                  const res = await onSyncAllCloud?.();
                  setFeedback(res?.message || 'Sincronización híbrida ejecutada.');
                } finally {
                  setIsSyncing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Sincronizar Red
            </button>

            <button
              type="button"
              onClick={handleLockMaster}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-700 cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              Bloquear
            </button>

            {onExitToPublicLogin && (
              <button
                type="button"
                onClick={onExitToPublicLogin}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Ir a Terminal
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* 1. KPIs Globales en Tiempo Real */}
        <section aria-label="KPIs Globales de la Red J$O" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Gimnasios Activos</span>
              <Building2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-neutral-950">
              {globalKpis.activeGymsCount}{' '}
              <span className="text-sm font-bold text-neutral-400">/ {globalKpis.totalGyms}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase text-neutral-500">
              <span>Solicitudes Pendientes</span>
              <Inbox className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black text-indigo-700">
              {globalKpis.pendingRequestsCount}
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
          </div>

          <div className="rounded-2xl border border-neutral-950 bg-neutral-950 text-white p-4">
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
        <nav className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-2xl border border-neutral-200 bg-white p-2">
          {[
            { id: 'gyms', label: `Alta y Gestión de Gimnasios (${gyms.length})`, icon: Building2 },
            { id: 'requests', label: `Bandeja de Solicitudes (${pendingRequests.length})`, icon: Inbox },
            { id: 'audit', label: 'Auditoría por Gimnasio', icon: Eye },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition cursor-pointer ${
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

        {/* TAB 1: ALTA Y GESTIÓN DE GIMNASIOS */}
        {activeTab === 'gyms' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Alta Privada de Nuevo Gimnasio
                </h2>
                <p className="text-xs text-neutral-500">
                  Genera `gym_id` único y base de datos aislada `jso_[gym_id]_*`.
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
                    placeholder="Ej. Black Horse Gym Norte"
                    className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Ciudad / Zona</label>
                    <input
                      type="text"
                      value={ciudad}
                      onChange={(e) => setCiudad(e.target.value)}
                      placeholder="Ej. Oaxaca"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Dueño / Titular</label>
                    <input
                      type="text"
                      value={duenoNombre}
                      onChange={(e) => setDuenoNombre(e.target.value)}
                      placeholder="Nombre dueño"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Teléfono</label>
                    <input
                      type="tel"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="9711234567"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm font-mono text-neutral-950"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Correo Admin</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="dueno@gym.mx"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-950"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Plan SaaS</label>
                    <select
                      value={plan}
                      onChange={(e) => setPlan(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-950"
                    >
                      <option value="Básico">Básico</option>
                      <option value="Pro Mensual">Pro Mensual</option>
                      <option value="Multi-Sucursal">Multi-Sucursal</option>
                      <option value="Master">Master</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-neutral-700 mb-1">Vigencia</label>
                    <input
                      type="date"
                      value={vigenciaISO}
                      onChange={(e) => setVigenciaISO(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm font-mono text-neutral-950"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Crear Gimnasio y Base Aislada
                </button>
              </form>
            </section>

            <section className="lg:col-span-7 rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-neutral-950">
                  Red de Gimnasios ({gyms.length})
                </h2>
                <span className="text-[11px] font-semibold text-neutral-500">
                  Control en vivo de acceso por sucursal
                </span>
              </div>

              <div className="space-y-2.5">
                {gyms.map((g) => {
                  const isSuspended = g.activo === false || Boolean(g.suspended);
                  const audit = gymAuditsMap.get(g.gym_id);
                  return (
                    <div
                      key={g.gym_id}
                      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isSuspended
                          ? 'border-red-200 bg-red-50/50'
                          : 'border-neutral-200 bg-neutral-50'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-neutral-950">
                            {g.nombreGym}
                          </span>
                          <span className="rounded-md bg-white border border-neutral-200 px-2 py-0.5 text-[10px] font-mono font-bold text-neutral-600">
                            {g.gym_id}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              isSuspended
                                ? 'bg-red-600 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {isSuspended ? 'Suspendido' : 'Activo'}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-600">
                          {g.ciudad || 'Sin ciudad'} · Dueño: {g.duenoNombre || 'Admin'} · Tel:{' '}
                          {g.telefono || g.whatsappNumero || '—'} · Plan: {g.plan || 'Pro'}
                        </div>
                        <div className="text-[11px] font-mono font-bold text-neutral-700">
                          Socios: {audit?.members.length ?? 0} · Ventas acumuladas:{' '}
                          {formatMXN(audit?.totalRevenueMXN ?? 0)}
                          {g.vigenciaISO ? ` · Vigencia: ${g.vigenciaISO}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAuditGymId(g.gym_id);
                            setActiveTab('audit');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Auditar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = onToggleGymStatus?.(g.gym_id);
                            if (res?.message) setFeedback(res.message);
                          }}
                          className={`rounded-xl px-3 py-2 text-xs font-bold text-white cursor-pointer ${
                            isSuspended
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-red-600 hover:bg-red-700'
                          }`}
                        >
                          {isSuspended ? 'Activar acceso' : 'Suspender acceso'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: BANDEJA DE SOLICITUDES */}
        {activeTab === 'requests' && (
          <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Bandeja de Solicitudes Entrantes ({gymRequests.length})
                </h2>
                <p className="text-xs text-neutral-500">
                  Aprueba para crear automáticamente su `gym_id`, administrador y base local/nube aislada.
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
                          onClick={() => {
                            const res = onResolveRequest?.({ requestId: req.id, action: 'approve' });
                            if (res?.gym?.gym_id) {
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

        {/* TAB 3: AUDITORÍA AISLADA POR GIMNASIO */}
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
                  {activeAudit.members.length}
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
              {/* Socios del gimnasio */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-neutral-950">
                  <Users className="h-4 w-4 text-indigo-600" />
                  Socios ({activeAudit.members.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 text-xs">
                  {activeAudit.members.length === 0 ? (
                    <p className="py-6 text-center text-neutral-400">Sin socios en esta sucursal.</p>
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

              {/* Productos que vende */}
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

              {/* Cortes de Caja */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-neutral-950">
                  <Scissors className="h-4 w-4 text-neutral-700" />
                  Cortes de Caja ({activeAudit.shiftHistory.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 text-xs">
                  {activeAudit.shiftHistory.length === 0 ? (
                    <p className="py-6 text-center text-neutral-400">Aún sin cortes cerrados.</p>
                  ) : (
                    activeAudit.shiftHistory.map((c) => (
                      <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-neutral-950">{c.fecha}</div>
                          <div className="text-[11px] text-neutral-500">
                            {c.trabajadorNombre} · Memb. {formatMXN(c.membresiasMXN)} · Prod.{' '}
                            {formatMXN(c.mostradorMXN)}
                          </div>
                        </div>
                        <span className="font-mono font-extrabold text-emerald-700">
                          {formatMXN(c.netoMXN)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Movimientos */}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-extrabold text-neutral-950">
                  <ArrowUpDown className="h-4 w-4 text-indigo-600" />
                  Movimientos en Turno ({activeAudit.transactions.length + activeAudit.expenses.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 text-xs">
                  {activeAudit.transactions.length === 0 && activeAudit.expenses.length === 0 ? (
                    <p className="py-6 text-center text-neutral-400">Sin movimientos abiertos.</p>
                  ) : (
                    <>
                      {activeAudit.transactions.map((t) => (
                        <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-neutral-950">{t.concepto}</div>
                            <div className="text-[11px] text-neutral-500">
                              {t.hora} · {t.metodo} · {t.origen}
                            </div>
                          </div>
                          <span className="font-mono font-extrabold text-emerald-700">
                            +{formatMXN(t.montoMXN)}
                          </span>
                        </div>
                      ))}
                      {activeAudit.expenses.map((e) => (
                        <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-neutral-950">{e.concepto}</div>
                            <div className="text-[11px] text-neutral-500">
                              {e.hora} · {e.metodo} · Egreso
                            </div>
                          </div>
                          <span className="font-mono font-extrabold text-red-700">
                            -{formatMXN(e.montoMXN)}
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-neutral-200 bg-white py-3.5 px-4 text-center text-xs font-mono font-semibold text-neutral-500">
        Powered by J$O · Consola Maestra
      </footer>
    </div>
  );
}

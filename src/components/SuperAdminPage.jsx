import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Crown,
  DollarSign,
  Dumbbell,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  fetchSuperAdminDashboardDataFromCloud,
  getSupabaseClient,
  signInSuperAdminWithSupabase,
  updateGymStatusAndExpiryInCloud,
  updateMemberPrivilegesInCloud,
  uploadAnnouncementImagesToStorage,
  upsertGymMasterToCloud,
  upsertSeasonRouletteSuperAdminInCloud,
  verifySuperAdminByEmailInCloud,
} from '../services/syncEngine';
import { formatMXN } from '../utils/storage';
import { slugifyGymName } from '../utils/tenantRouting';
import BlackHorseLogo from './BlackHorseLogo';

const AVAILABLE_SKINS = [
  { id: 'gold_champion', label: 'Gold Champion (Corona Dorada)', badge: '👑 VIP' },
  { id: 'obsidian_vip', label: 'Obsidian VIP (Negro Carbón Elite)', badge: '🖤 VIP' },
  { id: 'blood_crimson', label: 'Blood Crimson (Rojo Black Horse Pro)', badge: '🔥 PRO' },
  { id: 'black_horse_pro', label: 'Black Horse Pro Edition', badge: '⚡ PRO' },
];

export default function SuperAdminPage({ onExitToPublicLogin }) {
  const [authChecking, setAuthChecking] = useState(true);
  const [authorizedEmail, setAuthorizedEmail] = useState('');
  const [authorizedMember, setAuthorizedMember] = useState(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState('gyms'); // 'gyms' | 'revenue' | 'routines' | 'seasons' | 'vip'
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [gyms, setGyms] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [roulettes, setRoulettes] = useState([]);
  const [members, setMembers] = useState([]);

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
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  // Inspección de rutinas
  const [routineGymFilter, setRoutineGymFilter] = useState('all');
  const [routineSearch, setRoutineSearch] = useState('');

  // Temporadas / streak_roulettes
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

  // VIP / Skins & Multi-rutinas
  const [vipSearch, setVipSearch] = useState('');
  const [vipSelectedMemberId, setVipSelectedMemberId] = useState('');
  const [vipMaxRoutinesDraft, setVipMaxRoutinesDraft] = useState(1);
  const [vipSkinsDraft, setVipSkinsDraft] = useState([]);
  const [vipActiveSkinDraft, setVipActiveSkinDraft] = useState('');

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
      setTransactions(res.transactions || []);
      setRoutines(res.routines || []);
      setRoulettes(res.roulettes || []);
      setMembers(res.members || []);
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

  const revenueStats = useMemo(() => {
    let totalGlobal = 0;
    const byGym = new Map();
    for (const tx of transactions) {
      const amt = Number(tx?.amount) || 0;
      const gid = String(tx?.gym_id || 'default');
      const tipo = String(tx?.type || 'income').toLowerCase();
      totalGlobal += amt;
      const entry = byGym.get(gid) || {
        gymId: gid,
        gymName: gymNameById.get(gid) || gid,
        total: 0,
        membershipTotal: 0,
        posTotal: 0,
        count: 0,
      };
      entry.total += amt;
      entry.count += 1;
      if (tipo === 'pos') entry.posTotal += amt;
      else entry.membershipTotal += amt;
      byGym.set(gid, entry);
    }
    return {
      totalGlobal,
      branches: Array.from(byGym.values()).sort((a, b) => b.total - a.total),
    };
  }, [transactions, gymNameById]);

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

  const vipFilteredMembers = useMemo(() => {
    const q = String(vipSearch || '').trim().toLowerCase();
    if (!q) return members.slice(0, 25);
    return members
      .filter((m) =>
        `${m.nombre || m.name || ''} ${m.id || ''} ${m.telefono || m.phone || ''} ${m.email || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 25);
  }, [members, vipSearch]);

  const vipSelectedMember = useMemo(
    () => members.find((m) => m.id === vipSelectedMemberId) || null,
    [members, vipSelectedMemberId]
  );

  const handleSelectVipMember = (m) => {
    setVipSelectedMemberId(m.id);
    setVipMaxRoutinesDraft(Math.max(1, Math.min(4, Number(m.max_routines) || 1)));
    setVipSkinsDraft(Array.isArray(m.unlocked_skins) ? m.unlocked_skins : []);
    setVipActiveSkinDraft(m.active_skin || '');
  };

  const handleSaveGymForm = async (e) => {
    e.preventDefault();
    setFeedback('');
    setErrorMsg('');
    const slug = (gymSlugDraft || slugifyGymName(gymNameDraft)).toLowerCase().trim();
    const id = gymIdDraft.trim() || slug;
    const res = await upsertGymMasterToCloud({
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
      setErrorMsg(res.message || 'No se pudo guardar la sucursal.');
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
      scheduled_at: seasonDateDraft ? new Date(seasonDateDraft).toISOString() : new Date().toISOString(),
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
    if (!vipSelectedMember) return;
    setFeedback('');
    setErrorMsg('');
    const res = await updateMemberPrivilegesInCloud({
      memberId: vipSelectedMember.id,
      max_routines: vipMaxRoutinesDraft,
      unlocked_skins: vipSkinsDraft,
      active_skin: vipActiveSkinDraft || null,
    });
    if (!res.ok) {
      setErrorMsg(res.message || 'Error actualizando privilegios.');
      return;
    }
    setFeedback(`${vipSelectedMember.nombre || vipSelectedMember.name}: ${res.message}`);
    await loadDashboard();
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <BlackHorseLogo variant="horizontal" lightText size="lg" />
          <p className="text-xs text-zinc-400">Verificando autorización Super Admin...</p>
        </div>
      </div>
    );
  }

  if (!authorizedEmail) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white flex flex-col justify-center p-4 sm:p-6">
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
    <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 pb-24">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-[#0A0A0B]/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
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

        {/* KPIs Globales */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Sucursales</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{gyms.length}</div>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Ingresos Globales</div>
            <div className="text-xl font-black text-[#DC2626] font-mono mt-0.5">
              {formatMXN(revenueStats.totalGlobal)}
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Socios Totales</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{members.length}</div>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-3.5">
            <div className="text-[10px] font-bold uppercase text-zinc-400">Rutinas en Nube</div>
            <div className="text-xl font-black text-white font-mono mt-0.5">{routines.length}</div>
          </div>
        </div>

        {/* TAB 1: GIMNASIOS */}
        {activeTab === 'gyms' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Gimnasios y Sucursales (public.gyms)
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
                <Plus className="h-3.5 w-3.5" /> Nueva Sucursal
              </button>
            </div>

            {showGymForm && (
              <form
                onSubmit={handleSaveGymForm}
                className="rounded-2xl border border-[#DC2626]/50 bg-[#141417] p-4 space-y-3"
              >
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
                    placeholder="Teléfono WhatsApp"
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
                    Guardar en public.gyms
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {gyms.map((g) => (
                <div
                  key={g.id}
                  className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-white">{g.name || g.nombreGym}</div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        slug: {g.slug} · {g.city || g.ciudad || 'MX'} · Vence:{' '}
                        {g.expires_at || g.vigenciaISO || 'Sin fecha'}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                        g.status === 'suspended'
                          ? 'bg-red-950 text-red-300 border border-red-500/40'
                          : g.status === 'trial'
                          ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                          : 'bg-zinc-900 text-white border border-zinc-700'
                      }`}
                    >
                      {g.status} · {g.plan}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {['active', 'trial', 'suspended'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={async () => {
                          const r = await updateGymStatusAndExpiryInCloud({
                            gymId: g.id,
                            status: st,
                          });
                          setFeedback(r.message);
                          if (r.ok) await loadDashboard();
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                          g.status === st
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        {st === 'active' ? 'Activo' : st === 'trial' ? 'Trial' : 'Suspender'}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={async () => {
                        const base = new Date();
                        base.setDate(base.getDate() + 30);
                        const r = await updateGymStatusAndExpiryInCloud({
                          gymId: g.id,
                          vigenciaISO: base.toISOString().slice(0, 10),
                          status: 'active',
                        });
                        setFeedback(r.message);
                        if (r.ok) await loadDashboard();
                      }}
                      className="ml-auto rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-[#DC2626] cursor-pointer"
                    >
                      +30 días vigencia
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 2: INGRESOS GLOBALES (gym_transactions) */}
        {activeTab === 'revenue' && (
          <section className="space-y-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Ingresos Globales por Sucursal (public.gym_transactions)
            </h2>
            {revenueStats.branches.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-[#141417] p-6 text-center text-xs text-zinc-400">
                Aún no hay transacciones en <span className="font-mono">public.gym_transactions</span>.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {revenueStats.branches.map((b) => (
                  <div
                    key={b.gymId}
                    className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-white">{b.gymName}</span>
                      <span className="font-mono text-base font-black text-[#DC2626]">
                        {formatMXN(b.total)}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-400 flex flex-wrap gap-3 font-mono">
                      <span>Membresías: {formatMXN(b.membershipTotal)}</span>
                      <span>POS: {formatMXN(b.posTotal)}</span>
                      <span>({b.count} movs)</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-zinc-800 bg-[#141417] divide-y divide-zinc-800 max-h-96 overflow-y-auto">
              {transactions.slice(0, 60).map((tx) => (
                <div key={tx.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{tx.concept}</div>
                    <div className="text-[11px] font-mono text-zinc-400">
                      {gymNameById.get(tx.gym_id) || tx.gym_id} · {tx.payment_method} ·{' '}
                      {String(tx.created_at || '').slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  <span className="font-mono font-black text-white shrink-0">
                    {formatMXN(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 3: INSPECCIÓN DE RUTINAS */}
        {activeTab === 'routines' && (
          <section className="space-y-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Inspeccionar Rutinas de Cualquier Gimnasio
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
                <div key={r.id} className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-2">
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
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 4: TEMPORADAS / PREMIOS (streak_roulettes) */}
        {activeTab === 'seasons' && (
          <section className="space-y-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Temporadas y Premios (public.streak_roulettes)
            </h2>
            <form
              onSubmit={handleSaveSeason}
              className="rounded-2xl border border-zinc-800 bg-[#141417] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={seasonGymDraft}
                  onChange={(e) => setSeasonGymDraft(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                >
                  <option value="default">Sucursal Default</option>
                  {gyms.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name || g.nombreGym}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={seasonLabelDraft}
                  onChange={(e) => setSeasonLabelDraft(e.target.value)}
                  placeholder="Etiqueta (ej. T01)"
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                />
                <input
                  type="text"
                  required
                  value={seasonTitleDraft}
                  onChange={(e) => setSeasonTitleDraft(e.target.value)}
                  placeholder="Título temporada"
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={seasonPrizeDraft}
                  onChange={(e) => setSeasonPrizeDraft(e.target.value)}
                  placeholder="Premio (ej. Bote de Proteína)"
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
                <input
                  type="datetime-local"
                  value={seasonDateDraft}
                  onChange={(e) => setSeasonDateDraft(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-mono text-white"
                />
                <select
                  value={seasonStatusDraft}
                  onChange={(e) => setSeasonStatusDraft(e.target.value)}
                  className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                >
                  <option value="activa">Activa</option>
                  <option value="programada">Programada</option>
                  <option value="finalizada">Finalizada</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={seasonImgDraft}
                  onChange={(e) => setSeasonImgDraft(e.target.value)}
                  placeholder="URL de foto del premio"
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
                      const up = await uploadAnnouncementImagesToStorage([f], seasonGymDraft || 'default');
                      if (up?.ok && up.urls?.[0]) setSeasonImgDraft(up.urls[0]);
                      setIsUploadingPrizeImg(false);
                    }}
                  />
                </label>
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
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {roul.season_label} · {roul.prize_name} ({roul.status})
                    </div>
                    <div className="text-[11px] font-mono text-zinc-400">
                      {gymNameById.get(roul.gym_id) || roul.gym_id} · Cierre:{' '}
                      {String(roul.scheduled_at || '').slice(0, 16).replace('T', ' ')}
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
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Editar
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 5: VIP / SKINS & MULTI-RUTINAS (members) */}
        {activeTab === 'vip' && (
          <section className="space-y-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Skins VIP y Múltiples Rutinas (public.members)
            </h2>

            <div className="relative">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={vipSearch}
                onChange={(e) => setVipSearch(e.target.value)}
                placeholder="Buscar socio (ej. SOC-584, nombre, teléfono o correo)..."
                className="w-full rounded-xl border border-zinc-700 bg-[#141417] pl-9 pr-3 py-2.5 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
              {vipFilteredMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectVipMember(m)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                    vipSelectedMemberId === m.id
                      ? 'border-[#DC2626] bg-[#DC2626]/15'
                      : 'border-zinc-800 bg-[#141417] hover:border-zinc-600'
                  }`}
                >
                  <div className="text-xs font-black text-white truncate">
                    {m.nombre || m.name}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 truncate">
                    {m.id} · max_routines: {m.max_routines || 1}
                    {m.active_skin ? ` · skin: ${m.active_skin}` : ''}
                  </div>
                </button>
              ))}
            </div>

            {vipSelectedMember && (
              <div className="rounded-2xl border border-[#DC2626]/50 bg-[#141417] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-black text-white">
                      {vipSelectedMember.nombre || vipSelectedMember.name}
                    </div>
                    <div className="text-xs font-mono text-zinc-400">{vipSelectedMember.id}</div>
                  </div>
                  <Crown className="h-5 w-5 text-amber-400" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    Límite de rutinas simultáneas (max_routines)
                  </label>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setVipMaxRoutinesDraft(num)}
                        className={`flex-1 rounded-xl border py-2 text-xs font-black cursor-pointer ${
                          vipMaxRoutinesDraft === num
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                        }`}
                      >
                        {num} {num === 1 ? 'rutina' : 'rutinas'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">
                    Skins desbloqueadas (unlocked_skins)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                          className={`text-left rounded-xl border p-2.5 text-xs font-bold flex items-center justify-between cursor-pointer ${
                            hasSkin
                              ? 'border-amber-400 bg-amber-950/30 text-amber-200'
                              : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                          }`}
                        >
                          <span>{sk.label}</span>
                          <span>{hasSkin ? <Check className="h-4 w-4 text-amber-400" /> : sk.badge}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Skin activa (active_skin)
                  </label>
                  <select
                    value={vipActiveSkinDraft}
                    onChange={(e) => setVipActiveSkinDraft(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="">Estándar Black Horse</option>
                    {AVAILABLE_SKINS.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleSaveVipPrivileges}
                  className="w-full rounded-xl bg-[#DC2626] py-3 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
                >
                  Guardar privilegios VIP / Skins en Supabase
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Navegación inferior Mobile-First */}
      <nav
        aria-label="Navegación Super Admin"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-800 bg-[#0A0A0B]/95 backdrop-blur-md pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="max-w-5xl mx-auto px-2 py-1.5 grid grid-cols-5 gap-1">
          {[
            { id: 'gyms', label: 'Gyms', icon: Building2 },
            { id: 'revenue', label: 'Ingresos', icon: DollarSign },
            { id: 'routines', label: 'Rutinas', icon: Dumbbell },
            { id: 'seasons', label: 'Premios', icon: Trophy },
            { id: 'vip', label: 'VIP', icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] font-extrabold cursor-pointer ${
                  active ? 'text-[#DC2626]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

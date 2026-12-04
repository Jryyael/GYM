import crypto from 'node:crypto';
import { Router } from 'express';
import { store } from '../db/store.js';
import {
  buildMemberWeeklySummary,
  computeMemberAttendanceStats,
  normalizeCanonicalMuscleGroup,
  normalizeOpeningDays,
} from '../utils/attendanceUtils.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  computeMembershipExpiryISO,
  enrichMember,
  toISODate,
} from '../utils/memberUtils.js';
import { generateAntiSaturationRoutine, WEEKDAY_LABELS } from '../utils/routineEngine.js';

const WEEKDAY_ORDER = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
];
import {
  DEFAULT_GYM_ID,
  deriveDefaultPortalPin,
  filterByGym,
  normalizarTelefono,
  resolveGymId,
} from '../utils/tenant.js';

const PORTAL_TOKEN_SECRET =
  process.env.PORTAL_TOKEN_SECRET || 'gymflow_portal_hmac_dev_secret_change_in_prod';
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;
const portalLoginFailures = new Map();

function formatRemainingDuration(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}m ${sec}s` : `${sec}s`;
}

function getLockoutState(gymId, cleanPhone) {
  const key = `${gymId}:${cleanPhone}`;
  const rec = portalLoginFailures.get(key);
  if (!rec) return { locked: false, attempts: 0, remainingMs: 0 };
  const now = Date.now();
  if (rec.lockedUntil && rec.lockedUntil > now) {
    return { locked: true, attempts: rec.attempts, remainingMs: rec.lockedUntil - now };
  }
  if (rec.lockedUntil && rec.lockedUntil <= now) {
    portalLoginFailures.delete(key);
    return { locked: false, attempts: 0, remainingMs: 0 };
  }
  return { locked: false, attempts: rec.attempts || 0, remainingMs: 0 };
}

function registerFailedAttempt(gymId, cleanPhone) {
  const key = `${gymId}:${cleanPhone}`;
  const prev = portalLoginFailures.get(key) || { attempts: 0, lockedUntil: 0 };
  const now = Date.now();
  const attempts = (prev.attempts || 0) + 1;
  const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? now + PIN_LOCKOUT_MS : 0;
  portalLoginFailures.set(key, { attempts, lockedUntil, updatedAt: now });
  return {
    attempts,
    locked: lockedUntil > now,
    lockedUntil,
    remainingMs: Math.max(0, lockedUntil - now),
    remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - attempts),
  };
}

function clearFailedAttempts(gymId, cleanPhone) {
  portalLoginFailures.delete(`${gymId}:${cleanPhone}`);
}

function signPortalToken({ gym_id, memberId }) {
  const payloadB64 = Buffer.from(
    JSON.stringify({
      gym_id,
      memberId,
      role: 'socio',
      tipo: 'cliente',
      iat: Date.now(),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', PORTAL_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyPortalToken(rawToken) {
  if (typeof rawToken !== 'string' || !rawToken.includes('.')) return null;
  const [payloadB64, sig] = rawToken.split('.');
  if (!payloadB64 || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', PORTAL_TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed?.memberId || !parsed?.gym_id) return null;
    if (parsed.role !== 'socio') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeMemberForPortal(enriched = {}) {
  if (!enriched || typeof enriched !== 'object') return null;
  return {
    id: enriched.id,
    gym_id: enriched.gym_id || DEFAULT_GYM_ID,
    nombre: enriched.nombre || '',
    telefono: enriched.telefono || '',
    fotoUrl: enriched.fotoUrl || '',
    objetivo: enriched.objetivo || 'Hipertrofia',
    nivel: enriched.nivel || 'Intermedio',
    sexo: enriched.sexo === 'mujer' ? 'mujer' : 'hombre',
    diasPorSemana: Number(enriched.diasPorSemana) || 5,
    estaturaCm: Number(enriched.estaturaCm) > 0 ? Number(enriched.estaturaCm) : null,
    pesoHistorial: Array.isArray(enriched.pesoHistorial) ? enriched.pesoHistorial : [],
    exerciseLogs: Array.isArray(enriched.exerciseLogs) ? enriched.exerciseLogs.slice(0, 180) : [],
    frequencyPlan: enriched.frequencyPlan || null,
    notasRecomendacion:
      typeof enriched.notasRecomendacion === 'string' ? enriched.notasRecomendacion : '',
    coachAsignado: enriched.coachAsignado || '',
    tarifaHabitual: enriched.tarifaHabitual || 'mensualidad',
    fechaInicioGym: enriched.fechaInicioGym || '',
    fechaVencimiento: enriched.fechaVencimiento || '',
    diasRestantes: enriched.diasRestantes,
    diasVencido: enriched.diasVencido,
    estadoVencimiento: enriched.estadoVencimiento,
    estadoEtiqueta: enriched.estadoEtiqueta,
    mesesEnGym: enriched.mesesEnGym || 1,
    adeudoMXN: enriched.adeudoMXN || 0,
    enPiso: Boolean(enriched.enPiso),
    rutinaSemanal: enriched.rutinaSemanal,
    rutinaManual: enriched.rutinaManual,
    rutinasAgrupadas: enriched.rutinasAgrupadas,
    updated_at: enriched.updated_at || '',
  };
}

function resolveTenantOpeningDays(data, gymId) {
  const tenantRec = Array.isArray(data?.gyms)
    ? data.gyms.find((g) => g.gym_id === gymId)
    : null;
  return normalizeOpeningDays(tenantRec?.diasApertura || data?.gym?.diasApertura);
}

function phonesMatch(storedPhone = '', inputPhone = '') {
  const a = normalizarTelefono(storedPhone);
  const b = normalizarTelefono(inputPhone);
  if (!a || !b) return false;
  return a === b;
}

function buildPortalMonthlyPlan({ member, data }) {
  const cleanDays = Math.min(7, Math.max(1, Number(member.diasPorSemana) || 5));
  const fallbackCoach =
    member.coachAsignado || data.gym?.coachPrincipal || 'Coach Principal';
  const days = WEEKDAY_ORDER.slice(0, cleanDays).map((dayKey) => {
    const dayRoutine = generateAntiSaturationRoutine({
      machines: filterByGym(data.machines, member.gym_id || DEFAULT_GYM_ID),
      objetivo: member.objetivo || 'hipertrofia',
      nivel: member.nivel || 'intermedio',
      sexo: member.sexo === 'mujer' ? 'mujer' : 'hombre',
      diaSemana: dayKey,
      plantillasRutina: data.gym?.plantillasRutina,
      memberSchedule: member.rutinaSemanal,
      coachNombre: fallbackCoach,
    });
    return {
      dayKey,
      dayLabel: WEEKDAY_LABELS[dayKey],
      focusLabel: dayRoutine.enfoqueDia || 'Entrenamiento del día',
      exercises: dayRoutine.ejercicios || [],
    };
  });

  return {
    coachNombre: fallbackCoach,
    daysPerWeek: cleanDays,
    days,
  };
}

export function createPortalRouter({ realtimeAccess } = {}) {
  const router = Router();

  // POST /api/portal/login (WhatsApp + 4-digit PIN, isolated by gym_id + brute-force lockout)
  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const cleanPhone = normalizarTelefono(body.whatsapp || body.telefono || '');
      const pin = String(body.pin || '').replace(/\D/g, '').trim();

      if (!cleanPhone || cleanPhone.length < 10) {
        throw new AppError(
          'Ingresa un número de teléfono válido a 10 dígitos.',
          400,
          'INVALID_PORTAL_PHONE'
        );
      }
      if (!/^\d{4}$/.test(pin)) {
        throw new AppError(
          'El PIN debe tener exactamente 4 dígitos numéricos.',
          400,
          'INVALID_PORTAL_CREDENTIALS'
        );
      }

      const data = await store.read();
      const gymId = resolveGymId(req, data);

      const lockState = getLockoutState(gymId, cleanPhone);
      if (lockState.locked) {
        throw new AppError(
          `Demasiados intentos fallidos para este teléfono. Bloqueado temporalmente por 5 minutos (restan ${formatRemainingDuration(lockState.remainingMs)}).`,
          429,
          'PORTAL_RATE_LIMITED',
          { remainingMs: lockState.remainingMs }
        );
      }

      const tenantMembers = filterByGym(data.members, gymId);
      const phoneMatchesMember = tenantMembers.find((m) => phonesMatch(m.telefono, cleanPhone));
      const matched =
        phoneMatchesMember && deriveDefaultPortalPin(phoneMatchesMember) === pin
          ? phoneMatchesMember
          : null;

      if (!matched) {
        const failInfo = registerFailedAttempt(gymId, cleanPhone);
        if (failInfo.locked) {
          throw new AppError(
            `Demasiados intentos fallidos (5). Acceso bloqueado temporalmente por 5 minutos para este teléfono.`,
            429,
            'PORTAL_RATE_LIMITED',
            { remainingMs: failInfo.remainingMs }
          );
        }
        const reason = phoneMatchesMember
          ? `PIN incorrecto. Te quedan ${failInfo.remainingAttempts} intento(s) antes del bloqueo de 5 minutos.`
          : `Teléfono no registrado en este gimnasio. Te quedan ${failInfo.remainingAttempts} intento(s).`;
        throw new AppError(reason, 401, 'PORTAL_AUTH_FAILED', {
          remainingAttempts: failInfo.remainingAttempts,
        });
      }

      clearFailedAttempts(gymId, cleanPhone);
      const enriched = sanitizeMemberForPortal(enrichMember(matched));
      const monthlyPlan = buildPortalMonthlyPlan({ member: matched, data });
      const openingDays = resolveTenantOpeningDays(data, gymId);
      const memberAccessLogs = filterByGym(data.accessLogs || [], gymId);
      const attendanceSummary = computeMemberAttendanceStats({
        member: matched,
        accessLogs: memberAccessLogs,
        diasApertura: openingDays,
      });
      const weeklySummary = buildMemberWeeklySummary({
        member: matched,
        accessLogs: memberAccessLogs,
        diasApertura: openingDays,
      });
      const memberNotices = filterByGym(data.paymentNotices || [], gymId).filter(
        (n) => n.memberId === matched.id
      );
      const memberFrequencyRequests = filterByGym(data.frequencyRequests || [], gymId).filter(
        (r) => r.memberId === matched.id
      );
      const portalToken = signPortalToken({ gym_id: gymId, memberId: matched.id });

      res.json({
        ok: true,
        gym_id: gymId,
        role: 'socio',
        tipo: 'cliente',
        portalToken,
        session: {
          role: 'socio',
          tipo: 'cliente',
          gym_id: gymId,
          memberId: matched.id,
        },
        gym: {
          gym_id: gymId,
          nombreGym: data.gym?.nombreGym || 'GymFlow Centro',
          whatsappNumero: data.gym?.whatsappNumero || '',
          logoUrl: data.gym?.logoUrl || '',
          preciosPlanes: data.gym?.preciosPlanes || { mensualidad: 750, semana: 260, visita: 90 },
          coachPrincipal: monthlyPlan.coachNombre,
          diasApertura: openingDays,
          frasesMotivacionales:
            (Array.isArray(data?.gyms) ? data.gyms.find((g) => g.gym_id === gymId) : null)
              ?.frasesMotivacionales ||
            data.gym?.frasesMotivacionales ||
            null,
          recomendacionesObjetivo:
            (Array.isArray(data?.gyms) ? data.gyms.find((g) => g.gym_id === gymId) : null)
              ?.recomendacionesObjetivo ||
            data.gym?.recomendacionesObjetivo ||
            null,
        },
        member: enriched,
        monthlyPlan,
        attendanceSummary,
        weeklySummary,
        paymentNotices: memberNotices,
        frequencyRequests: memberFrequencyRequests,
      });
    })
  );

  // GET /api/portal/me (Authenticated single-member read — prevents URL/localStorage ID tampering)
  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      const tokenPayload = verifyPortalToken(req.headers['x-portal-token']);
      if (!tokenPayload) {
        throw new AppError('Sesión del portal inválida o expirada.', 401, 'PORTAL_TOKEN_INVALID');
      }

      const data = await store.read();
      const gymId = resolveGymId(req, data);
      if (tokenPayload.gym_id !== gymId) {
        throw new AppError(
          'Acceso denegado: el socio no pertenece a este gimnasio.',
          403,
          'TENANT_MISMATCH'
        );
      }

      const member = filterByGym(data.members, gymId).find((m) => m.id === tokenPayload.memberId);
      if (!member) {
        throw new AppError('Socio no encontrado en este gimnasio.', 404, 'MEMBER_NOT_FOUND');
      }

      const enriched = sanitizeMemberForPortal(enrichMember(member));
      const monthlyPlan = buildPortalMonthlyPlan({ member, data });
      const openingDays = resolveTenantOpeningDays(data, gymId);
      const memberAccessLogs = filterByGym(data.accessLogs || [], gymId);
      const attendanceSummary = computeMemberAttendanceStats({
        member,
        accessLogs: memberAccessLogs,
        diasApertura: openingDays,
      });
      const weeklySummary = buildMemberWeeklySummary({
        member,
        accessLogs: memberAccessLogs,
        diasApertura: openingDays,
      });
      const memberNotices = filterByGym(data.paymentNotices || [], gymId).filter(
        (n) => n.memberId === member.id
      );
      const memberFrequencyRequests = filterByGym(data.frequencyRequests || [], gymId).filter(
        (r) => r.memberId === member.id
      );

      res.json({
        ok: true,
        gym_id: gymId,
        role: 'socio',
        tipo: 'cliente',
        gym: {
          gym_id: gymId,
          nombreGym: data.gym?.nombreGym || 'GymFlow Centro',
          whatsappNumero: data.gym?.whatsappNumero || '',
          logoUrl: data.gym?.logoUrl || '',
          preciosPlanes: data.gym?.preciosPlanes || { mensualidad: 750, semana: 260, visita: 90 },
          coachPrincipal: monthlyPlan.coachNombre,
          diasApertura: openingDays,
          frasesMotivacionales:
            (Array.isArray(data?.gyms) ? data.gyms.find((g) => g.gym_id === gymId) : null)
              ?.frasesMotivacionales ||
            data.gym?.frasesMotivacionales ||
            null,
          recomendacionesObjetivo:
            (Array.isArray(data?.gyms) ? data.gyms.find((g) => g.gym_id === gymId) : null)
              ?.recomendacionesObjetivo ||
            data.gym?.recomendacionesObjetivo ||
            null,
        },
        member: enriched,
        monthlyPlan,
        attendanceSummary,
        weeklySummary,
        paymentNotices: memberNotices,
        frequencyRequests: memberFrequencyRequests,
      });
    })
  );

  // POST /api/portal/weight — Register or update daily weight (max 1 entry per day) + optional height
  router.post(
    '/weight',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const roleHeader = String(req.headers['x-user-role'] || '').trim().toLowerCase();
      const rawToken = req.headers['x-portal-token'];
      const tokenPayload = rawToken ? verifyPortalToken(rawToken) : null;

      if (rawToken && !tokenPayload) {
        throw new AppError('Token de sesión de socio inválido.', 401, 'PORTAL_TOKEN_INVALID');
      }
      if ((roleHeader === 'socio' || roleHeader === 'cliente') && !tokenPayload) {
        throw new AppError('Se requiere sesión autenticada del socio.', 401, 'PORTAL_TOKEN_REQUIRED');
      }

      const memberId = String(tokenPayload?.memberId || body.memberId || '').trim();
      if (!memberId) {
        throw new AppError('memberId es obligatorio.', 400, 'MISSING_MEMBER_ID');
      }

      const pesoKg = Number(body.pesoKg);
      if (!Number.isFinite(pesoKg) || pesoKg < 25 || pesoKg > 350) {
        throw new AppError('Ingresa un peso válido entre 25 kg y 350 kg.', 400, 'INVALID_WEIGHT');
      }

      const fecha =
        typeof body.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha)
          ? body.fecha
          : toISODate();
      const estaturaRaw = body.estaturaCm !== undefined && body.estaturaCm !== '' ? Number(body.estaturaCm) : null;
      if (estaturaRaw !== null && (!Number.isFinite(estaturaRaw) || estaturaRaw < 100 || estaturaRaw > 250)) {
        throw new AppError('Ingresa una estatura válida entre 100 cm y 250 cm.', 400, 'INVALID_HEIGHT');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);
      if (tokenPayload && (tokenPayload.gym_id !== gymId || tokenPayload.memberId !== memberId)) {
        throw new AppError('Acceso denegado para este socio o gimnasio.', 403, 'FORBIDDEN_CROSS_MEMBER');
      }

      const result = await store.update((draft) => {
        const idx = draft.members.findIndex(
          (m) => m.id === memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (idx === -1) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${memberId}`, 404, 'MEMBER_NOT_FOUND');
        }

        const cur = draft.members[idx];
        const nowIso = new Date().toISOString();
        const roundedKg = Math.round(pesoKg * 10) / 10;
        const entry = { fecha, pesoKg: roundedKg, updated_at: nowIso };
        const existingHist = Array.isArray(cur.pesoHistorial) ? cur.pesoHistorial : [];
        const nextHist = [
          ...existingHist.filter((item) => item.fecha !== fecha),
          entry,
        ]
          .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
          .slice(-180);

        const nextMember = {
          ...cur,
          ...(estaturaRaw !== null ? { estaturaCm: Math.round(estaturaRaw) } : {}),
          pesoHistorial: nextHist,
          updated_at: nowIso,
        };
        draft.members[idx] = nextMember;

        return {
          state: draft,
          result: {
            member: sanitizeMemberForPortal(enrichMember(nextMember)),
            entry,
          },
        };
      });

      res.json({ ok: true, gym_id: gymId, ...result });
    })
  );

  // GET /api/portal/payment-notices (Admin Caja list ONLY — never accessible to socio/cliente)
  router.get(
    '/payment-notices',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Acceso denegado para rol de socio.', 403, 'FORBIDDEN_MEMBER_ROLE');
      }
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const estado = req.query.estado ? String(req.query.estado).toLowerCase() : '';
      let list = filterByGym(data.paymentNotices || [], gymId);
      if (estado) {
        list = list.filter((n) => String(n.estado || '').toLowerCase() === estado);
      }
      res.json({
        ok: true,
        gym_id: gymId,
        total: list.length,
        paymentNotices: list,
      });
    })
  );

  // POST /api/portal/payment-notice (Member notifies upcoming payment at reception — does NOT activate yet)
  router.post(
    '/payment-notice',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
      const roleHeader = String(req.headers['x-user-role'] || '').trim().toLowerCase();
      const rawToken = req.headers['x-portal-token'];
      const tokenPayload = rawToken ? verifyPortalToken(rawToken) : null;

      if (rawToken && !tokenPayload) {
        throw new AppError('Token de sesión de socio inválido.', 401, 'PORTAL_TOKEN_INVALID');
      }
      if ((roleHeader === 'socio' || roleHeader === 'cliente') && !tokenPayload) {
        throw new AppError('Se requiere sesión autenticada del socio.', 401, 'PORTAL_TOKEN_REQUIRED');
      }

      const cuandoPaga =
        typeof body.cuandoPaga === 'string' && body.cuandoPaga.trim()
          ? body.cuandoPaga.trim().slice(0, 40)
          : 'Hoy';
      const horaLlegada =
        typeof body.horaLlegada === 'string' && body.horaLlegada.trim()
          ? body.horaLlegada.trim().slice(0, 20)
          : '18:00';
      const metodoPago = body.metodoPago === 'Transferencia' ? 'Transferencia' : 'Efectivo';
      const tarifa = body.tarifa === 'Semana' ? 'Semana' : 'Mensualidad';

      if (!memberId) {
        throw new AppError('memberId es obligatorio.', 400, 'MISSING_MEMBER_ID');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      if (tokenPayload) {
        if (tokenPayload.gym_id !== gymId || tokenPayload.memberId !== memberId) {
          throw new AppError(
            'Acceso denegado: no puedes registrar avisos para otro socio o gimnasio.',
            403,
            'FORBIDDEN_CROSS_MEMBER'
          );
        }
      }

      const createdNotice = await store.update((draft) => {
        const tenantMembers = filterByGym(draft.members, gymId);
        const member = tenantMembers.find((m) => m.id === memberId);
        if (!member) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${memberId}`, 404, 'MEMBER_NOT_FOUND');
        }

        if (!Array.isArray(draft.paymentNotices)) {
          draft.paymentNotices = [];
        }

        const alreadyPending = draft.paymentNotices.find(
          (n) =>
            (n.gym_id || DEFAULT_GYM_ID) === gymId &&
            n.memberId === member.id &&
            n.estado === 'pendiente'
        );
        if (alreadyPending) {
          throw new AppError(
            'Ya tienes un aviso pendiente de confirmación en recepción.',
            409,
            'DUPLICATE_PENDING_NOTICE'
          );
        }

        const planKey = tarifa.toLowerCase();
        const montoMXN =
          Number(body.montoMXN) ||
          Number(draft.gym?.preciosPlanes?.[planKey]) ||
          (tarifa === 'Semana' ? 260 : 750);
        const nowIso = new Date().toISOString();

        const notice = {
          id: body.id || `AVP-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          memberId: member.id,
          memberNombre: member.nombre,
          telefono: normalizarTelefono(member.telefono || ''),
          cuandoPaga,
          horaLlegada,
          metodoPago,
          tarifa,
          montoMXN,
          estado: 'pendiente',
          createdAt: nowIso,
          updated_at: body.updated_at || nowIso,
        };

        draft.paymentNotices.unshift(notice);
        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          timestamp: notice.createdAt,
          accion: 'AVISO_PAGO_PORTAL',
          detalle: `${member.nombre} avisó pago (${tarifa} $${montoMXN} · ${metodoPago}) para ${cuandoPaga} ${horaLlegada}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: notice };
      });

      realtimeAccess?.broadcast?.('payment_notice', {
        gym_id: gymId,
        notice: createdNotice,
      });

      res.status(201).json({ ok: true, gym_id: gymId, notice: createdNotice });
    })
  );

  // POST /api/portal/payment-notices/confirm-all (Admin bulk approve all valid pending notices in gym)
  router.post(
    '/payment-notices/confirm-all',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Acceso denegado: solo recepción/Admin puede confirmar pagos.', 403, 'FORBIDDEN_MEMBER_ROLE');
      }
      const actor =
        typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim()
          ? req.headers['x-user-name'].trim()
          : 'Administrador';

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const bulkOutcome = await store.update((draft) => {
        if (!Array.isArray(draft.paymentNotices)) draft.paymentNotices = [];
        const today = toISODate();
        const nowIso = new Date().toISOString();
        const hora = nowIso.slice(11, 19);

        const confirmedNotices = [];
        const updatedMembers = [];

        for (let i = 0; i < draft.paymentNotices.length; i += 1) {
          const notice = draft.paymentNotices[i];
          if ((notice.gym_id || DEFAULT_GYM_ID) !== gymId || notice.estado !== 'pendiente') {
            continue;
          }
          const mIdx = draft.members.findIndex(
            (m) => m.id === notice.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
          );
          if (mIdx === -1) continue;

          const curMember = draft.members[mIdx];
          const tipo = String(notice.tarifa || 'mensualidad').toLowerCase();
          const metodo = String(notice.metodoPago || 'efectivo').toLowerCase();
          const montoMXN = Number(notice.montoMXN) || 750;
          const baseDate =
            curMember.fechaVencimiento && curMember.fechaVencimiento > today
              ? curMember.fechaVencimiento
              : today;
          const nuevaFechaVencimiento = computeMembershipExpiryISO(baseDate, tipo);

          const updatedMember = {
            ...curMember,
            tarifaHabitual: tipo,
            montoHabitualMXN: montoMXN,
            fechaVencimiento: nuevaFechaVencimiento,
            ultimoPagoFecha: today,
            renovacionesTotales: (curMember.renovacionesTotales || 0) + 1,
            updated_at: nowIso,
          };
          draft.members[mIdx] = updatedMember;
          updatedMembers.push(enrichMember(updatedMember));

          const updatedNotice = {
            ...notice,
            estado: 'confirmado',
            confirmedAt: nowIso,
            confirmedBy: actor,
            updated_at: nowIso,
          };
          draft.paymentNotices[i] = updatedNotice;
          confirmedNotices.push(updatedNotice);

          draft.renewals.unshift({
            id: `REN-${Date.now().toString().slice(-6)}-${i}`,
            gym_id: gymId,
            fecha: today,
            createdAt: nowIso,
            memberId: updatedMember.id,
            memberNombre: updatedMember.nombre,
            tipo,
            metodo,
            montoMXN,
            noticeId: notice.id,
          });
          draft.cashRegister.movements.unshift({
            id: `MOV-${Date.now().toString().slice(-6)}-${i}`,
            gym_id: gymId,
            fecha: today,
            hora,
            tipo: 'membresia',
            concepto: `${tipo.charAt(0).toUpperCase() + tipo.slice(1)} (Aviso Portal) — ${updatedMember.nombre}`,
            metodo,
            montoMXN,
            memberId: updatedMember.id,
            turno: req.body?.turno || draft.cashRegister?.turnoActual || 'Matutino',
            trabajadorNombre: actor,
          });
        }

        if (confirmedNotices.length > 0) {
          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            timestamp: nowIso,
            accion: 'AVISOS_CONFIRMADOS_MASIVO',
            detalle: `${confirmedNotices.length} aviso(s) de pago aprobados en lote por ${actor}.`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
        }

        return {
          state: draft,
          result: {
            confirmedCount: confirmedNotices.length,
            notices: confirmedNotices,
            members: updatedMembers,
          },
        };
      });

      for (let i = 0; i < bulkOutcome.notices.length; i += 1) {
        realtimeAccess?.broadcast?.('payment_notice_confirmed', {
          gym_id: gymId,
          notice: bulkOutcome.notices[i],
          member: bulkOutcome.members[i],
        });
      }

      res.json({ ok: true, gym_id: gymId, ...bulkOutcome });
    })
  );

  // POST /api/portal/payment-notices/:id/confirm (Admin receives payment -> charges in cash register + extends membership)
  router.post(
    '/payment-notices/:id/confirm',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Acceso denegado: solo recepción/Admin puede confirmar pagos.', 403, 'FORBIDDEN_MEMBER_ROLE');
      }
      const { id } = req.params;
      const body = req.body || {};
      const actor =
        typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim()
          ? req.headers['x-user-name'].trim()
          : 'Administrador';

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const confirmedOutcome = await store.update((draft) => {
        if (!Array.isArray(draft.paymentNotices)) draft.paymentNotices = [];
        const nIdx = draft.paymentNotices.findIndex(
          (n) => n.id === id && (n.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (nIdx === -1) {
          throw new AppError(`Aviso de pago no encontrado: ${id}`, 404, 'NOTICE_NOT_FOUND');
        }
        const notice = draft.paymentNotices[nIdx];
        if (notice.estado === 'confirmado') {
          throw new AppError('Este aviso de pago ya fue confirmado.', 409, 'ALREADY_CONFIRMED');
        }

        const mIdx = draft.members.findIndex(
          (m) => m.id === notice.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (mIdx === -1) {
          throw new AppError(`Socio no encontrado: ${notice.memberId}`, 404, 'MEMBER_NOT_FOUND');
        }

        const today = toISODate();
        const nowIso = new Date().toISOString();
        const hora = nowIso.slice(11, 19);
        const curMember = draft.members[mIdx];

        const tipo = String(body.tarifa || notice.tarifa || 'mensualidad').toLowerCase();
        const metodo = String(body.metodoPago || notice.metodoPago || 'efectivo').toLowerCase();
        const montoMXN = Number(body.montoMXN ?? notice.montoMXN) || 750;

        const baseDate =
          curMember.fechaVencimiento && curMember.fechaVencimiento > today
            ? curMember.fechaVencimiento
            : today;
        const nuevaFechaVencimiento = computeMembershipExpiryISO(baseDate, tipo);

        const updatedMember = {
          ...curMember,
          tarifaHabitual: tipo,
          montoHabitualMXN: montoMXN,
          fechaVencimiento: nuevaFechaVencimiento,
          ultimoPagoFecha: today,
          renovacionesTotales: (curMember.renovacionesTotales || 0) + 1,
        };
        draft.members[mIdx] = updatedMember;

        const updatedNotice = {
          ...notice,
          estado: 'confirmado',
          montoMXN,
          metodoPago: body.metodoPago || notice.metodoPago,
          confirmedAt: nowIso,
          confirmedBy: actor,
        };
        draft.paymentNotices[nIdx] = updatedNotice;

        const renewal = {
          id: `REN-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          fecha: today,
          createdAt: nowIso,
          memberId: updatedMember.id,
          memberNombre: updatedMember.nombre,
          tipo,
          metodo,
          montoMXN,
          noticeId: notice.id,
        };
        draft.renewals.unshift(renewal);

        const movement = {
          id: `MOV-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          fecha: today,
          hora,
          tipo: 'membresia',
          concepto: `${tipo.charAt(0).toUpperCase() + tipo.slice(1)} (Aviso Portal) — ${updatedMember.nombre}`,
          metodo,
          montoMXN,
          memberId: updatedMember.id,
          turno: req.body?.turno || draft.cashRegister?.turnoActual || 'Matutino',
          trabajadorNombre: String(req.headers['x-user-name'] || roleHeader || 'Admin'),
        };
        draft.cashRegister.movements.unshift(movement);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          timestamp: nowIso,
          accion: 'AVISO_PAGO_CONFIRMADO',
          detalle: `${updatedMember.nombre} · ${tipo} $${montoMXN} (${metodo}) · Vence ${nuevaFechaVencimiento}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            notice: updatedNotice,
            member: enrichMember(updatedMember),
            renewal,
            movement,
          },
        };
      });

      realtimeAccess?.broadcast?.('payment_notice_confirmed', {
        gym_id: gymId,
        ...confirmedOutcome,
      });

      res.json({ ok: true, gym_id: gymId, ...confirmedOutcome });
    })
  );

  // POST /api/portal/payment-notices/:id/cancel
  router.post(
    '/payment-notices/:id/cancel',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Acceso denegado: solo recepción/Admin puede cancelar avisos.', 403, 'FORBIDDEN_MEMBER_ROLE');
      }
      const { id } = req.params;
      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const cancelled = await store.update((draft) => {
        if (!Array.isArray(draft.paymentNotices)) draft.paymentNotices = [];
        const nIdx = draft.paymentNotices.findIndex(
          (n) => n.id === id && (n.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (nIdx === -1) {
          throw new AppError(`Aviso no encontrado: ${id}`, 404, 'NOTICE_NOT_FOUND');
        }
        draft.paymentNotices[nIdx] = {
          ...draft.paymentNotices[nIdx],
          estado: 'cancelado',
          cancelledAt: new Date().toISOString(),
        };
        return { state: draft, result: draft.paymentNotices[nIdx] };
      });

      res.json({ ok: true, gym_id: gymId, notice: cancelled });
    })
  );

  // POST /api/portal/exercise-log — Save exercise completion ("hecho" / "saltado") by date + muscle group
  router.post(
    '/exercise-log',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const roleHeader = String(req.headers['x-user-role'] || '').trim().toLowerCase();
      const rawToken = req.headers['x-portal-token'];
      const tokenPayload = rawToken ? verifyPortalToken(rawToken) : null;

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      let targetMemberId = body.memberId;
      if (tokenPayload) {
        if (tokenPayload.gym_id !== gymId) {
          throw new AppError('Acceso denegado: gimnasio no coincide.', 403, 'TENANT_MISMATCH');
        }
        targetMemberId = tokenPayload.memberId;
      } else if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Inicia sesión en el Portal para registrar ejercicios.', 401, 'PORTAL_TOKEN_REQUIRED');
      }

      const ejercicio = String(body.ejercicio || '').trim();
      if (!ejercicio) {
        throw new AppError('Nombre del ejercicio requerido.', 400, 'VALIDATION_ERROR');
      }
      const statusRaw = String(body.status || 'hecho').trim().toLowerCase();
      const validStatuses = new Set(['hecho', 'saltado', 'pendiente']);
      if (!validStatuses.has(statusRaw)) {
        throw new AppError('Estado de ejercicio inválido.', 400, 'VALIDATION_ERROR');
      }

      const fecha = toISODate(body.fecha || new Date());
      const diaKey = String(body.diaKey || 'lunes').trim().toLowerCase();
      const grupoMuscular = normalizeCanonicalMuscleGroup(body.grupoMuscular || '', ejercicio);
      const nowIso = new Date().toISOString();

      const outcome = await store.update((draft) => {
        const mIdx = draft.members.findIndex(
          (m) => m.id === targetMemberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (mIdx === -1) {
          throw new AppError('Socio no encontrado en este gimnasio.', 404, 'MEMBER_NOT_FOUND');
        }
        const member = draft.members[mIdx];
        const prevLogs = Array.isArray(member.exerciseLogs) ? [...member.exerciseLogs] : [];
        const filteredLogs = prevLogs.filter(
          (item) => !(item.fecha === fecha && item.diaKey === diaKey && item.ejercicio === ejercicio)
        );
        if (statusRaw !== 'pendiente') {
          filteredLogs.unshift({
            uuid: body.uuid || `exlog-${crypto.randomBytes(5).toString('hex')}`,
            fecha,
            diaKey,
            ejercicio,
            grupoMuscular,
            status: statusRaw,
            updated_at: nowIso,
          });
        }
        const updatedMember = {
          ...member,
          exerciseLogs: filteredLogs.slice(0, 300),
          updated_at: nowIso,
        };
        draft.members[mIdx] = updatedMember;

        const openingDays = resolveTenantOpeningDays(draft, gymId);
        const weeklySummary = buildMemberWeeklySummary({
          member: updatedMember,
          accessLogs: filterByGym(draft.accessLogs || [], gymId),
          diasApertura: openingDays,
        });

        return {
          state: draft,
          result: {
            member: sanitizeMemberForPortal(enrichMember(updatedMember)),
            weeklySummary,
          },
        };
      });

      realtimeAccess?.broadcast?.('portal_exercise_logged', {
        gym_id: gymId,
        memberId: targetMemberId,
        fecha,
        ejercicio,
        status: statusRaw,
      });

      res.json({ ok: true, gym_id: gymId, ...outcome });
    })
  );

  // POST /api/portal/frequency-request — Auto-apply F2/F3 or submit "Pedirle este ajuste a mi Coach" (F4 safety enforced)
  router.post(
    '/frequency-request',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const roleHeader = String(req.headers['x-user-role'] || '').trim().toLowerCase();
      const rawToken = req.headers['x-portal-token'];
      const tokenPayload = rawToken ? verifyPortalToken(rawToken) : null;

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      let targetMemberId = body.memberId;
      if (tokenPayload) {
        if (tokenPayload.gym_id !== gymId) {
          throw new AppError('Acceso denegado: gimnasio no coincide.', 403, 'TENANT_MISMATCH');
        }
        targetMemberId = tokenPayload.memberId;
      } else if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Inicia sesión en el Portal para enviar solicitudes.', 401, 'PORTAL_TOKEN_REQUIRED');
      }

      const muscle = normalizeCanonicalMuscleGroup(body.muscle || 'Pecho', '');
      const frequency = Math.min(4, Math.max(2, Number(body.frequency) || 2));
      const largeMuscles = new Set(['Pierna', 'Pecho', 'Espalda']);
      const isLarge = largeMuscles.has(muscle);
      const wantAutoApply = Boolean(body.autoApply);
      if (wantAutoApply && frequency >= 4 && isLarge) {
        throw new AppError(
          `Bloqueo de seguridad: Frecuencia 4 en ${muscle} no puede auto-aplicarse por riesgo de sobreentrenamiento. Envíalo como solicitud al Coach.`,
          400,
          'F4_SAFETY_BLOCKED'
        );
      }

      const nowIso = new Date().toISOString();
      const outcome = await store.update((draft) => {
        if (!Array.isArray(draft.frequencyRequests)) draft.frequencyRequests = [];
        const mIdx = draft.members.findIndex(
          (m) => m.id === targetMemberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (mIdx === -1) {
          throw new AppError('Socio no encontrado en este gimnasio.', 404, 'MEMBER_NOT_FOUND');
        }
        const member = draft.members[mIdx];
        const schedulePatch =
          body.schedulePatch && typeof body.schedulePatch === 'object' ? body.schedulePatch : null;

        if (wantAutoApply && schedulePatch) {
          const updatedMember = {
            ...member,
            rutinaSemanal: {
              ...(member.rutinaSemanal || {}),
              ...schedulePatch,
            },
            frequencyPlan: {
              muscle,
              frequency,
              appliedAt: nowIso,
              approvedBy: 'Auto-ajuste Portal',
            },
            updated_at: nowIso,
          };
          draft.members[mIdx] = updatedMember;
          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            timestamp: nowIso,
            accion: 'FRECUENCIA_AUTO_APLICADA',
            detalle: `${updatedMember.nombre} ajustó ${muscle} a F${frequency}`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
          return {
            state: draft,
            result: {
              autoApplied: true,
              request: null,
              member: sanitizeMemberForPortal(enrichMember(updatedMember)),
            },
          };
        }

        const existingPending = draft.frequencyRequests.find(
          (r) =>
            (r.gym_id || DEFAULT_GYM_ID) === gymId &&
            r.memberId === member.id &&
            r.muscle === muscle &&
            r.estado === 'pendiente'
        );
        if (existingPending) {
          throw new AppError(
            `Ya tienes una solicitud pendiente para ${muscle}. Espera respuesta de tu Coach.`,
            409,
            'DUPLICATE_FREQUENCY_REQUEST'
          );
        }

        const requestRecord = {
          id: body.id || `FREQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          uuid: body.uuid || `freq-${crypto.randomBytes(5).toString('hex')}`,
          gym_id: gymId,
          memberId: member.id,
          memberNombre: member.nombre,
          coachAsignado: member.coachAsignado || body.coachAsignado || 'Coach General',
          muscle,
          frequency,
          isLargeMuscle: isLarge,
          warning: String(body.warning || ''),
          nota: String(body.nota || '').trim(),
          schedulePatch,
          estado: 'pendiente',
          createdAt: nowIso,
          updated_at: nowIso,
        };
        draft.frequencyRequests.unshift(requestRecord);
        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          timestamp: nowIso,
          accion: 'SOLICITUD_FRECUENCIA',
          detalle: `${member.nombre} pidió F${frequency} en ${muscle} a ${requestRecord.coachAsignado}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            autoApplied: false,
            request: requestRecord,
            member: sanitizeMemberForPortal(enrichMember(member)),
          },
        };
      });

      realtimeAccess?.broadcast?.('frequency_request_created', {
        gym_id: gymId,
        ...outcome,
      });

      res.status(outcome.autoApplied ? 200 : 201).json({ ok: true, gym_id: gymId, ...outcome });
    })
  );

  // GET /api/portal/frequency-requests — Scoped list for Coach / Admin / Encargado (or authenticated member)
  router.get(
    '/frequency-requests',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const rawToken = req.headers['x-portal-token'];
      const tokenPayload = rawToken ? verifyPortalToken(rawToken) : null;
      let items = filterByGym(data.frequencyRequests || [], gymId);
      if (tokenPayload) {
        if (tokenPayload.gym_id !== gymId) {
          throw new AppError('Acceso denegado: gimnasio no coincide.', 403, 'TENANT_MISMATCH');
        }
        items = items.filter((r) => r.memberId === tokenPayload.memberId);
      }
      res.json({ ok: true, gym_id: gymId, frequencyRequests: items });
    })
  );

  // POST /api/portal/frequency-requests/:id/resolve — Coach / Encargado / Admin approves or rejects
  router.post(
    '/frequency-requests/:id/resolve',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Acceso denegado: solo Coach o Admin puede resolver solicitudes.', 403, 'FORBIDDEN_MEMBER_ROLE');
      }
      const { id } = req.params;
      const { accion = 'aprobar', respuestaCoach = '' } = req.body || {};
      const approve = String(accion).toLowerCase() === 'aprobar';
      const preData = await store.read();
      const gymId = resolveGymId(req, preData);
      const nowIso = new Date().toISOString();

      const resolved = await store.update((draft) => {
        if (!Array.isArray(draft.frequencyRequests)) draft.frequencyRequests = [];
        const rIdx = draft.frequencyRequests.findIndex(
          (r) => r.id === id && (r.gym_id || DEFAULT_GYM_ID) === gymId
        );
        if (rIdx === -1) {
          throw new AppError(`Solicitud no encontrada: ${id}`, 404, 'FREQUENCY_REQUEST_NOT_FOUND');
        }
        const existingReq = draft.frequencyRequests[rIdx];
        const nextReq = {
          ...existingReq,
          estado: approve ? 'aprobada' : 'rechazada',
          respuestaCoach: String(respuestaCoach || '').trim(),
          resolvedAt: nowIso,
          resolvedBy: String(req.headers['x-user-name'] || roleHeader || 'Coach'),
          updated_at: nowIso,
        };
        draft.frequencyRequests[rIdx] = nextReq;

        let updatedMember = null;
        if (approve) {
          const mIdx = draft.members.findIndex(
            (m) => m.id === existingReq.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
          );
          if (mIdx !== -1) {
            const member = draft.members[mIdx];
            const patchedSchedule =
              existingReq.schedulePatch && typeof existingReq.schedulePatch === 'object'
                ? { ...(member.rutinaSemanal || {}), ...existingReq.schedulePatch }
                : member.rutinaSemanal;
            updatedMember = {
              ...member,
              rutinaSemanal: patchedSchedule,
              frequencyPlan: {
                muscle: existingReq.muscle,
                frequency: existingReq.frequency,
                appliedAt: nowIso,
                approvedBy: nextReq.resolvedBy,
              },
              updated_at: nowIso,
            };
            draft.members[mIdx] = updatedMember;
          }
        }

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          timestamp: nowIso,
          accion: approve ? 'FRECUENCIA_APROBADA_COACH' : 'FRECUENCIA_RECHAZADA_COACH',
          detalle: `${existingReq.memberNombre} · ${existingReq.muscle} F${existingReq.frequency}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            request: nextReq,
            member: updatedMember ? enrichMember(updatedMember) : null,
          },
        };
      });

      realtimeAccess?.broadcast?.('frequency_request_resolved', {
        gym_id: gymId,
        ...resolved,
      });

      res.json({ ok: true, gym_id: gymId, ...resolved });
    })
  );

  return router;
}

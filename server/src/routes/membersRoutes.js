import { Router } from 'express';
import { store } from '../db/store.js';
import { defaultDigitalPersonaBridge } from '../utils/digitalPersonaBridge.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { checkIdempotency, saveIdempotency } from '../utils/idempotency.js';
import {
  addDaysISO,
  appendRoutineHistoryEntry,
  computeMembershipExpiryISO,
  enrichMember,
  normalizeText,
  sortMembersByUrgency,
  toISODate,
} from '../utils/memberUtils.js';
import {
  belongsToGym,
  deriveDefaultPortalPin,
  filterByGym,
  normalizarTelefono,
  resolveGymId,
} from '../utils/tenant.js';

const PLAN_DAYS = {
  mensualidad: 30,
  semana: 7,
  visita: 1,
};

const PLAN_DEFAULT_AMOUNTS = {
  mensualidad: 750,
  semana: 260,
  visita: 90,
};

const VALID_METHODS = new Set(['efectivo', 'transferencia', 'tarjeta']);

export function createMembersRouter({ fingerprintBridge, realtimeAccess } = {}) {
  const router = Router();
  const dpBridge = fingerprintBridge || defaultDigitalPersonaBridge;

  // GET /api/members?order=urgencia&estado=por_vencer&search=...
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const now = new Date();
      let list = filterByGym(data.members, gymId).map((m) => enrichMember(m, now));

      const search = normalizeText(req.query.search || '');
      const estado = String(req.query.estado || '').trim().toLowerCase();

      if (estado && ['al_dia', 'por_vencer', 'vencido'].includes(estado)) {
        list = list.filter((m) => m.estadoVencimiento === estado);
      }

      if (search) {
        list = list.filter(
          (m) =>
            normalizeText(m.nombre).includes(search) ||
            normalizeText(m.id).includes(search) ||
            normalizeText(m.huellaId || '').includes(search) ||
            normalizeText(m.telefono || '').includes(search)
        );
      }

      if (req.query.order === 'urgencia') {
        list = sortMembersByUrgency(list);
      }

      res.json({
        ok: true,
        gym_id: gymId,
        total: list.length,
        members: list,
      });
    })
  );

  // GET /api/members/calendar?month=YYYY-MM
  router.get(
    '/calendar',
    asyncHandler(async (req, res) => {
      const monthParam = String(req.query.month || toISODate().slice(0, 7)).trim();
      if (!/^\d{4}-\d{2}$/.test(monthParam)) {
        throw new AppError('El parámetro month debe tener formato YYYY-MM.', 400, 'INVALID_MONTH');
      }

      const data = await store.read();
      const daysMap = new Map();

      const ensureDay = (dateStr) => {
        if (!daysMap.has(dateStr)) {
          daysMap.set(dateStr, {
            date: dateStr,
            vencimientosCount: 0,
            renovacionesCount: 0,
            cobrosCount: 0,
            totalCobradoMXN: 0,
          });
        }
        return daysMap.get(dateStr);
      };

      for (const m of data.members) {
        if (m.fechaVencimiento && m.fechaVencimiento.startsWith(monthParam)) {
          ensureDay(m.fechaVencimiento).vencimientosCount += 1;
        }
      }

      for (const r of data.renewals || []) {
        if (r.fecha && r.fecha.startsWith(monthParam)) {
          const entry = ensureDay(r.fecha);
          entry.renovacionesCount += 1;
        }
      }

      const allMovements = [
        ...(data.cashRegister?.movements || []),
        // Also include historical renewals if not in current open movements
      ];
      const seenRenewalDates = new Set();

      for (const r of data.renewals || []) {
        if (r.fecha && r.fecha.startsWith(monthParam)) {
          const entry = ensureDay(r.fecha);
          entry.cobrosCount += 1;
          entry.totalCobradoMXN += Number(r.montoMXN) || 0;
          seenRenewalDates.add(r.id);
        }
      }

      for (const mov of allMovements) {
        if (mov.fecha && mov.fecha.startsWith(monthParam) && mov.tipo === 'mostrador') {
          const entry = ensureDay(mov.fecha);
          entry.cobrosCount += 1;
          entry.totalCobradoMXN += Number(mov.montoMXN) || 0;
        }
      }

      const days = [...daysMap.values()].sort((a, b) => a.date.localeCompare(b.date));
      res.json({
        ok: true,
        month: monthParam,
        days,
      });
    })
  );

  // GET /api/members/calendar/:date (YYYY-MM-DD)
  router.get(
    '/calendar/:date',
    asyncHandler(async (req, res) => {
      const dateStr = String(req.params.date || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        throw new AppError('La fecha debe tener formato YYYY-MM-DD.', 400, 'INVALID_DATE');
      }

      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const now = new Date();

      const vencimientos = filterByGym(data.members, gymId)
        .filter((m) => m.fechaVencimiento === dateStr)
        .map((m) => enrichMember(m, now));

      const renovaciones = filterByGym(data.renewals || [], gymId).filter((r) => r.fecha === dateStr);
      const cobrosCaja = filterByGym(data.cashRegister?.movements || [], gymId).filter(
        (c) => c.fecha === dateStr
      );

      res.json({
        ok: true,
        gym_id: gymId,
        date: dateStr,
        resumen: {
          vencimientos: vencimientos.length,
          renovaciones: renovaciones.length,
          cobrosMostrador: cobrosCaja.filter((c) => c.tipo === 'mostrador').length,
        },
        vencimientos,
        renovaciones,
        cobrosCaja,
      });
    })
  );

  // GET /api/members/:id/history
  router.get(
    '/:id/history',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const member = data.members.find((m) => m.id === id && belongsToGym(m, gymId));
      if (!member) {
        throw new AppError(`Socio no encontrado en este gimnasio: ${id}`, 404, 'MEMBER_NOT_FOUND');
      }

      const renovaciones = filterByGym(data.renewals || [], gymId).filter((r) => r.memberId === id);
      const totalPagadoMXN = renovaciones.reduce((sum, r) => sum + (Number(r.montoMXN) || 0), 0);

      res.json({
        ok: true,
        gym_id: gymId,
        member: enrichMember(member),
        renovaciones,
        totalRenovaciones: Math.max(member.renovacionesTotales || 0, renovaciones.length),
        totalPagadoMXN,
      });
    })
  );

  // POST /api/members
  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const body = req.body || {};
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
      if (!nombre) {
        throw new AppError('El campo nombre es obligatorio.', 400, 'MISSING_NAME');
      }

      const today = toISODate();
      const tarifa = PLAN_DAYS[body.tarifaHabitual] ? body.tarifaHabitual : 'mensualidad';
      const days = PLAN_DAYS[tarifa];
      const cobrarAhora = body.cobrarAhora !== false;
      const metodo = VALID_METHODS.has(String(body.metodo || 'efectivo').toLowerCase())
        ? String(body.metodo || 'efectivo').toLowerCase()
        : 'efectivo';
      const montoMXN =
        body.montoMXN !== undefined
          ? Math.max(1, Number(body.montoMXN) || PLAN_DEFAULT_AMOUNTS[tarifa])
          : PLAN_DEFAULT_AMOUNTS[tarifa];

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const created = await store.update((draft) => {
        const id = `SOC-${Math.floor(110 + Math.random() * 889)}`;
        const huellaId =
          typeof body.huellaId === 'string' && body.huellaId.trim()
            ? body.huellaId.trim()
            : '';

        if (huellaId) {
          const duplicate = filterByGym(draft.members, gymId).find(
            (m) => String(m.huellaId || '').toLowerCase() === huellaId.toLowerCase()
          );
          if (duplicate) {
            throw new AppError(
              `La huella "${huellaId}" ya está asignada a ${duplicate.nombre}.`,
              409,
              'DUPLICATE_FINGERPRINT'
            );
          }
        }

        const rawExplicitPin = body.pinPortal !== undefined ? body.pinPortal : body.pin;
        if (
          rawExplicitPin !== undefined &&
          (typeof rawExplicitPin !== 'string' || !/^\d{4}$/.test(rawExplicitPin.trim()))
        ) {
          throw new AppError(
            'El PIN del portal debe tener exactamente 4 dígitos numéricos.',
            400,
            'INVALID_PORTAL_PIN'
          );
        }

        const rawPhoneInput = typeof body.telefono === 'string' ? body.telefono.trim() : '';
        const cleanPhone = normalizarTelefono(rawPhoneInput);
        if (cleanPhone) {
          const dupPhone = filterByGym(draft.members, gymId).find(
            (m) => normalizarTelefono(m.telefono) === cleanPhone
          );
          if (dupPhone) {
            throw new AppError(
              `El teléfono ${cleanPhone} ya pertenece al socio ${dupPhone.nombre} en este gimnasio.`,
              409,
              'DUPLICATE_PHONE'
            );
          }
        }

        const nowIso = new Date().toISOString();
        const newMember = {
          id,
          gym_id: gymId,
          updated_at: typeof body.updated_at === 'string' && body.updated_at ? body.updated_at : nowIso,
          huellaId,
          pinPortal: deriveDefaultPortalPin({ ...body, telefono: cleanPhone || rawPhoneInput }),
          huellaTemplate:
            typeof body.huellaTemplate === 'string' && body.huellaTemplate.trim()
              ? body.huellaTemplate.trim()
              : '',
          huellaFpHash:
            typeof body.huellaFpHash === 'string' && body.huellaFpHash.trim()
              ? body.huellaFpHash.trim()
              : '',
          huellaFormat:
            typeof body.huellaFormat === 'string' && body.huellaFormat.trim()
              ? body.huellaFormat.trim()
              : '',
          huellaRegistradaAt: huellaId ? new Date().toISOString() : null,
          huellaPuertoUsb:
            huellaId && typeof body.huellaPuertoUsb === 'string'
              ? body.huellaPuertoUsb.trim()
              : null,
          nombre,
          telefono: cleanPhone || rawPhoneInput,
          fotoUrl: typeof body.fotoUrl === 'string' ? body.fotoUrl.trim() : '',
          tarifaHabitual: tarifa,
          montoHabitualMXN: montoMXN,
          fechaInicioGym: today,
          fechaVencimiento:
            typeof body.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.fechaVencimiento)
              ? body.fechaVencimiento
              : cobrarAhora
              ? computeMembershipExpiryISO(today, tarifa)
              : addDaysISO(today, -1),
          ultimoPagoFecha: cobrarAhora ? today : null,
          renovacionesTotales: cobrarAhora ? 1 : 0,
          objetivo: typeof body.objetivo === 'string' ? body.objetivo : 'Ganar masa muscular',
          sexo: body.sexo === 'mujer' ? 'mujer' : 'hombre',
          ...(body.rutinaSemanal && typeof body.rutinaSemanal === 'object'
            ? { rutinaSemanal: body.rutinaSemanal }
            : {}),
          historialRutinas: [
            {
              mesNumero: 1,
              fecha: today,
              objetivo: typeof body.objetivo === 'string' ? body.objetivo : 'Ganar masa muscular',
            },
          ],
          nivel: typeof body.nivel === 'string' ? body.nivel : 'intermedio',
          estaturaCm:
            body.estaturaCm !== undefined && Number(body.estaturaCm) >= 100 && Number(body.estaturaCm) <= 250
              ? Math.round(Number(body.estaturaCm))
              : null,
          pesoHistorial: Array.isArray(body.pesoHistorial) ? body.pesoHistorial : [],
          enPiso: false,
          ultimaVisitaAt: null,
        };

        draft.members.unshift(newMember);

        if (cobrarAhora) {
          const nowIso = new Date().toISOString();
          const hora = nowIso.slice(11, 19);
          draft.renewals.unshift({
            id: `REN-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            fecha: today,
            createdAt: nowIso,
            memberId: newMember.id,
            memberNombre: newMember.nombre,
            tipo: tarifa,
            metodo,
            montoMXN,
          });
          draft.cashRegister.movements.unshift({
            id: `MOV-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            fecha: today,
            hora,
            tipo: 'membresia',
            concepto: `Alta ${tarifa} — ${newMember.nombre}`,
            metodo,
            montoMXN,
            memberId: newMember.id,
            turno: body.turno || draft.cashRegister?.turnoActual || 'Matutino',
            trabajadorNombre: req.headers['x-user-name'] || req.headers['x-user-role'] || 'Admin',
          });
        }

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'ALTA_SOCIO',
          detalle: `${newMember.nombre} (${newMember.id}) registrado${cobrarAhora ? ` y cobrado $${montoMXN}` : ''}.`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: enrichMember(newMember) };
      });

      const responsePayload = { ok: true, member: created };
      if (created?.huellaId) {
        await realtimeAccess?.refreshCandidates();
      }
      saveIdempotency(req, 201, responsePayload);
      res.status(201).json(responsePayload);
    })
  );

  // PATCH /api/members/:id
  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const body = req.body || {};

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const updated = await store.update((draft) => {
        const idx = draft.members.findIndex((m) => m.id === id && belongsToGym(m, gymId));
        if (idx === -1) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${id}`, 404, 'MEMBER_NOT_FOUND');
        }

        const current = draft.members[idx];
        const next = { ...current };

        if (typeof body.nombre === 'string' && body.nombre.trim()) next.nombre = body.nombre.trim();
        if (typeof body.telefono === 'string') {
          const rawPhone = body.telefono.trim();
          const cleanPhone = normalizarTelefono(rawPhone);
          if (cleanPhone) {
            const dupPhone = filterByGym(draft.members, gymId).find(
              (m) => m.id !== id && normalizarTelefono(m.telefono) === cleanPhone
            );
            if (dupPhone) {
              throw new AppError(
                `El teléfono ${cleanPhone} ya pertenece al socio ${dupPhone.nombre} en este gimnasio.`,
                409,
                'DUPLICATE_PHONE'
              );
            }
          }
          next.telefono = cleanPhone || rawPhone;
        }
        next.updated_at =
          typeof body.updated_at === 'string' && body.updated_at
            ? body.updated_at
            : new Date().toISOString();
        if (typeof body.fotoUrl === 'string') next.fotoUrl = body.fotoUrl.trim();
        if (typeof body.huellaId === 'string') {
          next.huellaId = body.huellaId.trim();
          next.huellaRegistradaAt = next.huellaId ? new Date().toISOString() : null;
        }
        if (typeof body.objetivo === 'string' && body.objetivo.trim()) {
          const nextGoal = body.objetivo.trim();
          next.historialRutinas = appendRoutineHistoryEntry(current, nextGoal);
          next.objetivo = nextGoal;
        }
        if (typeof body.notasRecomendacion === 'string') {
          next.notasRecomendacion = body.notasRecomendacion.trim().slice(0, 300);
        }
        if (typeof body.nivel === 'string') next.nivel = body.nivel;
        if (body.estaturaCm !== undefined) {
          const h = Number(body.estaturaCm);
          if (Number.isFinite(h) && h >= 100 && h <= 250) {
            next.estaturaCm = Math.round(h);
          }
        }
        if (body.diasPorSemana !== undefined) {
          const d = Number(body.diasPorSemana);
          if (Number.isFinite(d) && d >= 1 && d <= 7) next.diasPorSemana = Math.round(d);
        }
        if (body.sexo === 'hombre' || body.sexo === 'mujer') {
          next.sexo = body.sexo;
        }
        if (body.rutinaSemanal && typeof body.rutinaSemanal === 'object') {
          next.rutinaSemanal = body.rutinaSemanal;
        } else if (body.rutinaSemanal === null) {
          delete next.rutinaSemanal;
        }
        if (body.rutinaManual && typeof body.rutinaManual === 'object') {
          next.rutinaManual = body.rutinaManual;
          if (typeof body.rutinaManual.coachNombre === 'string' && body.rutinaManual.coachNombre.trim()) {
            next.coachAsignado = body.rutinaManual.coachNombre.trim();
          }
        } else if (body.rutinaManual === null) {
          delete next.rutinaManual;
        }
        if (typeof body.coachAsignado === 'string' && body.coachAsignado.trim()) {
          next.coachAsignado = body.coachAsignado.trim();
        }
        if (typeof body.tarifaHabitual === 'string' && PLAN_DAYS[body.tarifaHabitual.toLowerCase()]) {
          next.tarifaHabitual = body.tarifaHabitual.toLowerCase();
          const configuredPrice = draft.gym.preciosPlanes?.[next.tarifaHabitual];
          if (configuredPrice) next.montoHabitualMXN = configuredPrice;
        }
        if (body.montoHabitualMXN !== undefined) {
          const amt = Number(body.montoHabitualMXN);
          if (Number.isFinite(amt) && amt > 0) next.montoHabitualMXN = Math.round(amt);
        }
        if (
          typeof body.fechaVencimiento === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.fechaVencimiento)
        ) {
          next.fechaVencimiento = body.fechaVencimiento;
        }
        const rawIncomingPin = body.pinPortal !== undefined ? body.pinPortal : body.pin;
        if (rawIncomingPin !== undefined) {
          const cleanPin = typeof rawIncomingPin === 'string' ? rawIncomingPin.trim() : '';
          if (!/^\d{4}$/.test(cleanPin)) {
            throw new AppError(
              'El PIN del portal debe tener exactamente 4 dígitos numéricos.',
              400,
              'INVALID_PORTAL_PIN'
            );
          }
          next.pinPortal = cleanPin;
          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            timestamp: new Date().toISOString(),
            accion: 'ACTUALIZAR_PIN_SOCIO',
            detalle: `PIN del portal actualizado para ${next.nombre} (${next.id}).`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
        }

        draft.members[idx] = next;
        return { state: draft, result: enrichMember(next) };
      });

      res.json({ ok: true, member: updated });
    })
  );

  // POST /api/members/:id/renovar
  router.post(
    '/:id/renovar',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const { id } = req.params;
      const body = req.body || {};
      const tipo = String(body.tipo || 'mensualidad').toLowerCase();
      if (!PLAN_DAYS[tipo]) {
        throw new AppError(
          'tipo debe ser "mensualidad", "semana" o "visita".',
          400,
          'INVALID_PLAN_TYPE'
        );
      }

      const metodo = String(body.metodo || 'efectivo').toLowerCase();
      if (!VALID_METHODS.has(metodo)) {
        throw new AppError(
          'metodo debe ser "efectivo", "transferencia" o "tarjeta".',
          400,
          'INVALID_PAYMENT_METHOD'
        );
      }

      const montoMXNInput = body.montoMXN !== undefined ? Number(body.montoMXN) : null;
      if (montoMXNInput !== null && (!Number.isFinite(montoMXNInput) || montoMXNInput <= 0)) {
        throw new AppError('montoMXN debe ser mayor a 0.', 400, 'INVALID_AMOUNT');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const result = await store.update((draft) => {
        const idx = draft.members.findIndex((m) => m.id === id && belongsToGym(m, gymId));
        if (idx === -1) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${id}`, 404, 'MEMBER_NOT_FOUND');
        }

        const montoMXN =
          montoMXNInput ??
          draft.gym?.preciosPlanes?.[tipo] ??
          PLAN_DEFAULT_AMOUNTS[tipo];

        const today = toISODate();
        const nowIso = new Date().toISOString();
        const hora = nowIso.slice(11, 19);
        const current = draft.members[idx];

        // If still active, extend from current expiry; if expired, extend from today
        // Mensualidad grants 1 full month + 1 extra courtesy day
        const baseDate =
          current.fechaVencimiento && current.fechaVencimiento > today
            ? current.fechaVencimiento
            : today;
        const nuevaFechaVencimiento = computeMembershipExpiryISO(baseDate, tipo);

        const updatedMember = {
          ...current,
          tarifaHabitual: tipo,
          montoHabitualMXN: montoMXN,
          fechaVencimiento: nuevaFechaVencimiento,
          ultimoPagoFecha: today,
          renovacionesTotales: (current.renovacionesTotales || 0) + 1,
        };
        draft.members[idx] = updatedMember;

        const renewal = {
          id: `REN-${Date.now().toString().slice(-6)}`,
          fecha: today,
          createdAt: nowIso,
          memberId: updatedMember.id,
          memberNombre: updatedMember.nombre,
          tipo,
          metodo,
          montoMXN,
        };
        draft.renewals.unshift(renewal);

        const movement = {
          id: `MOV-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          fecha: today,
          hora,
          tipo: 'membresia',
          concepto: `${tipo.charAt(0).toUpperCase() + tipo.slice(1)} — ${updatedMember.nombre}`,
          metodo,
          montoMXN,
          memberId: updatedMember.id,
          turno: req.body?.turno || draft.cashRegister?.turnoActual || 'Matutino',
          trabajadorNombre: req.headers['x-user-name'] || req.headers['x-user-role'] || 'Admin',
        };
        draft.cashRegister.movements.unshift(movement);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'RENOVACION_MEMBRESIA',
          detalle: `${updatedMember.nombre} · ${tipo} $${montoMXN} (${metodo}) · Vence ${nuevaFechaVencimiento}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            member: enrichMember(updatedMember),
            renewal,
            movement,
          },
        };
      });

      const responsePayload = { ok: true, ...result };
      saveIdempotency(req, 200, responsePayload);
      res.json(responsePayload);
    })
  );

  // POST /api/members/:id/fingerprint
  // Saves real DigitalPersona template from 3-step capture OR captures directly via captureFromReader
  router.post(
    '/:id/fingerprint',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const body = req.body || {};

      let templateBase64 =
        typeof body.huellaTemplate === 'string' && body.huellaTemplate.trim()
          ? body.huellaTemplate.trim()
          : '';
      let fpHash =
        typeof body.huellaFpHash === 'string' && body.huellaFpHash.trim()
          ? body.huellaFpHash.trim()
          : '';
      let format =
        typeof body.huellaFormat === 'string' && body.huellaFormat.trim()
          ? body.huellaFormat.trim()
          : '';
      let readerName = '';

      // Direct physical capture when requested OR when no template & no manual ID supplied
      if (body.captureFromReader === true || (!templateBase64 && !body.huellaId)) {
        const ac = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) ac.abort();
        });
        const runCapture = () =>
          dpBridge.captureFingerprintSample({
            step: Number(body.step) || 1,
            timeoutMs: Math.min(60000, Math.max(3000, Number(body.timeoutMs) || 25000)),
            purpose: 'enroll',
            signal: ac.signal,
          });
        try {
          const cap = realtimeAccess
            ? await realtimeAccess.withEnrollmentPause(runCapture)
            : await runCapture();
          templateBase64 = cap.templateBase64;
          fpHash = cap.fpHash || '';
          format = cap.format || cap.sdkKind || 'DPFP';
          readerName = cap.readerName || cap.deviceName || 'DigitalPersona U.are.U 4500';
        } catch (err) {
          throw new AppError(
            err?.message || 'No se pudo conectar con el lector DigitalPersona.',
            502,
            err?.code || 'DIGITALPERSONA_CAPTURE_ERROR',
            err?.details
          );
        }
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const saved = await store.update((draft) => {
        const idx = draft.members.findIndex((m) => m.id === id && belongsToGym(m, gymId));
        if (idx === -1) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${id}`, 404, 'MEMBER_NOT_FOUND');
        }

        const usedSet = new Set(
          draft.members
            .filter((m) => m.id !== id && m.huellaId)
            .map((m) => String(m.huellaId).toLowerCase())
        );

        let huellaId =
          typeof body.huellaId === 'string' && body.huellaId.trim()
            ? body.huellaId.trim()
            : `DP-${(fpHash || Date.now().toString(16)).slice(0, 6).toUpperCase()}`;

        if (body.huellaId && usedSet.has(huellaId.toLowerCase())) {
          throw new AppError(
            `La huella "${huellaId}" ya está registrada en otro socio.`,
            409,
            'DUPLICATE_FINGERPRINT'
          );
        }

        while (usedSet.has(huellaId.toLowerCase())) {
          huellaId = `DP-${Math.floor(100000 + Math.random() * 899999)}`;
        }

        const puertoUsb =
          readerName ||
          (typeof body.puertoUsb === 'string' && body.puertoUsb.trim()
            ? body.puertoUsb.trim()
            : draft.gym?.usbReader?.puerto || 'DigitalPersona U.are.U 4500');

        draft.members[idx] = {
          ...draft.members[idx],
          huellaId,
          ...(templateBase64 ? { huellaTemplate: templateBase64 } : {}),
          ...(fpHash ? { huellaFpHash: fpHash } : {}),
          ...(format ? { huellaFormat: format } : {}),
          huellaRegistradaAt: new Date().toISOString(),
          huellaPuertoUsb: puertoUsb,
        };

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'HUELLA_REGISTRADA',
          detalle: `${draft.members[idx].nombre} (${id}) · ${huellaId} (${puertoUsb})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            huellaId,
            puertoUsb,
            hasTemplate: Boolean(draft.members[idx].huellaTemplate),
            fpHash: draft.members[idx].huellaFpHash || null,
            member: enrichMember(draft.members[idx]),
          },
        };
      });

      await realtimeAccess?.refreshCandidates();
      res.json({ ok: true, ...saved });
    })
  );

  // DELETE /api/members/:id (Admin only)
  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: solo Admin puede borrar socios.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);
      const { id } = req.params;
      const removed = await store.update((draft) => {
        const idx = draft.members.findIndex((m) => m.id === id && belongsToGym(m, gymId));
        if (idx === -1) {
          throw new AppError(`Socio no encontrado en este gimnasio: ${id}`, 404, 'MEMBER_NOT_FOUND');
        }
        const [deleted] = draft.members.splice(idx, 1);
        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'BAJA_SOCIO',
          detalle: `Socio eliminado: ${deleted.nombre} (${deleted.id})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);
        return { state: draft, result: deleted };
      });

      res.json({ ok: true, deleted: removed });
    })
  );

  // POST /api/members/import-bulk — Universal CSV/Excel Migration strictly scoped by gym_id
  router.post(
    '/import-bulk',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Permiso denegado: solo Admin o Encargado puede importar socios.', 403, 'FORBIDDEN_ROLE');
      }
      const rows = Array.isArray(req.body?.members) ? req.body.members : [];
      const preData = await store.read();
      const gymId = resolveGymId(req, preData);
      const today = toISODate();
      const nowIso = new Date().toISOString();

      const outcome = await store.update((draft) => {
        const gymMembers = filterByGym(draft.members, gymId);
        const existingPhones = new Set(
          gymMembers.map((m) => normalizarTelefono(m.telefono || '')).filter(Boolean)
        );
        const existingNames = new Set(
          gymMembers.map((m) => String(m.nombre || '').trim().toLowerCase()).filter(Boolean)
        );
        const existingIds = new Set((draft.members || []).map((m) => m.id));
        let seq = 100 + (draft.members || []).length;
        const nextId = () => {
          seq += 1;
          while (existingIds.has(`SOC-${seq}`)) seq += 1;
          existingIds.add(`SOC-${seq}`);
          return `SOC-${seq}`;
        };

        const importedMembers = [];
        let skippedCount = 0;

        for (const item of rows) {
          const raw = item?.memberPayload ? item.memberPayload : item;
          const cleanName = String(raw?.nombre || '').trim();
          if (!cleanName || cleanName.length < 2) {
            skippedCount += 1;
            continue;
          }
          const cleanPhone = normalizarTelefono(raw.telefono || '');
          if (cleanPhone && existingPhones.has(cleanPhone)) {
            skippedCount += 1;
            continue;
          }
          if (!cleanPhone && existingNames.has(cleanName.toLowerCase())) {
            skippedCount += 1;
            continue;
          }

          const tarifaRaw = String(raw.tarifaHabitual || 'mensualidad').toLowerCase();
          const tarifa = PLAN_DAYS[tarifaRaw] ? tarifaRaw : 'mensualidad';
          const pinPortal = deriveDefaultPortalPin({
            ...raw,
            telefono: cleanPhone || raw.telefono,
          });
          const expiry =
            typeof raw.fechaVencimiento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.fechaVencimiento)
              ? raw.fechaVencimiento
              : computeMembershipExpiryISO(today, tarifa);

          const memberRec = {
            id: raw.id && !existingIds.has(raw.id) ? raw.id : nextId(),
            gym_id: gymId,
            updated_at: nowIso,
            nombre: cleanName,
            telefono: cleanPhone || '',
            pinPortal,
            fotoUrl: '',
            huellaId: '',
            huellaTemplate: '',
            huellaFpHash: '',
            huellaFormat: '',
            tarifaHabitual: tarifa,
            montoHabitualMXN:
              Number(raw.montoHabitualMXN) ||
              draft.gym.preciosPlanes?.[tarifa] ||
              PLAN_DEFAULT_AMOUNTS[tarifa] ||
              750,
            fechaInicioGym: today,
            fechaVencimiento: expiry,
            ultimoPagoFecha: today,
            renovacionesTotales: 1,
            objetivo: String(raw.objetivo || 'Ganar masa muscular').trim(),
            notasRecomendacion: String(raw.notasRecomendacion || '').trim().slice(0, 300),
            estaturaCm:
              Number(raw.estaturaCm) >= 100 && Number(raw.estaturaCm) <= 250
                ? Math.round(Number(raw.estaturaCm))
                : null,
            sexo: raw.sexo === 'mujer' ? 'mujer' : 'hombre',
            nivel: 'intermedio',
            enPiso: false,
            ultimaVisitaAt: null,
          };

          if (cleanPhone) existingPhones.add(cleanPhone);
          existingNames.add(cleanName.toLowerCase());
          importedMembers.push(memberRec);
        }

        if (importedMembers.length > 0) {
          draft.members = [...importedMembers, ...(draft.members || [])];
          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            gym_id: gymId,
            timestamp: nowIso,
            accion: 'IMPORTACION_MASIVA',
            detalle: `${importedMembers.length} socios importados, ${skippedCount} omitidos.`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
        }

        return {
          state: draft,
          result: {
            importedCount: importedMembers.length,
            skippedCount,
            importedMembers: importedMembers.map((m) => enrichMember(m)),
          },
        };
      });

      if (outcome.importedCount > 0) {
        await realtimeAccess?.refreshCandidates?.();
      }

      res.status(201).json({
        ok: true,
        gym_id: gymId,
        ...outcome,
        message: `${outcome.importedCount} socios importados, ${outcome.skippedCount} omitidos por duplicado/error.`,
      });
    })
  );

  return router;
}

import { Router } from 'express';
import { store } from '../db/store.js';
import { normalizeCanonicalMuscleGroup } from '../utils/attendanceUtils.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  computeMembershipExpiryISO,
  addDaysISO,
  enrichMember,
  toISODate,
} from '../utils/memberUtils.js';
import {
  DEFAULT_GYM_ID,
  deriveDefaultPortalPin,
  filterByGym,
  normalizarTelefono,
  resolveGymId,
} from '../utils/tenant.js';

export function createSyncRouter({ realtimeAccess } = {}) {
  const router = Router();

  // GET /api/sync/status
  router.get(
    '/sync/status',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const syncedForGym = (data.syncedOperationIds || []).filter((id) =>
        String(id).startsWith(`${gymId}:`)
      );
      res.json({
        ok: true,
        online: true,
        gym_id: gymId,
        syncedCount: syncedForGym.length,
        serverTime: new Date().toISOString(),
      });
    })
  );

  // POST /api/sync/batch — Idempotent cloud sync for operations recorded while offline
  router.post(
    '/sync/batch',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const ops = Array.isArray(body.operations) ? body.operations : [];
      if (ops.length === 0) {
        res.json({ ok: true, applied: 0, skippedDuplicates: 0, results: [] });
        return;
      }

      const data = await store.read();
      const gymId = resolveGymId(req, data);

      const batchOutcome = await store.update((draft) => {
        if (!Array.isArray(draft.syncedOperationIds)) {
          draft.syncedOperationIds = [];
        }
        const seenKeys = new Set(draft.syncedOperationIds);
        const results = [];
        let applied = 0;
        let skippedDuplicates = 0;

        // Enforce chronological execution order using updated_at / createdAt
        const orderedOps = [...ops].sort((a, b) => {
          const ta = Date.parse(a?.updated_at || a?.payload?.updated_at || a?.createdAt || 0) || 0;
          const tb = Date.parse(b?.updated_at || b?.payload?.updated_at || b?.createdAt || 0) || 0;
          return ta - tb;
        });

        for (const op of orderedOps) {
          const opId = String(op?.uuid || op?.operationId || '').trim();
          const opType = String(op?.type || '').trim();
          const payload = op?.payload && typeof op.payload === 'object' ? op.payload : {};
          const opGymId = String(op?.gym_id || payload?.gym_id || gymId).trim();
          const nowIso = new Date().toISOString();
          const incomingUpdatedAt = String(
            op?.updated_at || payload?.updated_at || op?.createdAt || nowIso
          );
          const incomingMs = Date.parse(incomingUpdatedAt) || 0;

          if (!opId || !opType) continue;
          if (opGymId !== gymId) {
            results.push({ operationId: opId, uuid: opId, status: 'rejected_tenant_mismatch' });
            continue;
          }

          const dedupeKey = `${gymId}:${opId}`;
          if (seenKeys.has(dedupeKey)) {
            skippedDuplicates += 1;
            results.push({ operationId: opId, uuid: opId, status: 'duplicate_skipped' });
            continue;
          }

          const today = toISODate();
          const hora = nowIso.slice(11, 19);
          let opResultStatus = 'applied';

          if (opType === 'CREATE_MEMBER') {
            const existsById = payload.id && draft.members.some((m) => m.id === payload.id);
            const cleanPhone = normalizarTelefono(payload.telefono || '');
            const dupByPhone =
              cleanPhone &&
              filterByGym(draft.members, gymId).find(
                (m) => normalizarTelefono(m.telefono) === cleanPhone && m.id !== payload.id
              );
            if (!existsById && !dupByPhone && payload.nombre) {
              const tarifa = String(payload.tarifaHabitual || payload.feeType || 'mensualidad').toLowerCase();
              const monto = Number(payload.montoMXN ?? payload.amount) || 750;
              const cobrarAhora = payload.cobrarAhora !== false;
              const member = {
                id: payload.id || `SOC-${Date.now().toString().slice(-5)}`,
                gym_id: gymId,
                updated_at: incomingUpdatedAt,
                nombre: String(payload.nombre).trim(),
                telefono: cleanPhone || String(payload.telefono || '').trim(),
                pinPortal: deriveDefaultPortalPin({ ...payload, telefono: cleanPhone || payload.telefono }),
                fotoUrl: payload.fotoUrl || '',
                huellaId: payload.huellaId || '',
                huellaTemplate: payload.huellaTemplate || '',
                huellaFpHash: payload.huellaFpHash || '',
                huellaFormat: payload.huellaFormat || '',
                tarifaHabitual: tarifa,
                montoHabitualMXN: monto,
                fechaInicioGym: today,
                fechaVencimiento: cobrarAhora
                  ? computeMembershipExpiryISO(today, tarifa)
                  : addDaysISO(today, -1),
                ultimoPagoFecha: cobrarAhora ? today : null,
                renovacionesTotales: cobrarAhora ? 1 : 0,
                objetivo: payload.objetivo || 'Ganar masa muscular',
                sexo: payload.sexo === 'mujer' ? 'mujer' : 'hombre',
                nivel: payload.nivel || 'intermedio',
                enPiso: false,
                ultimaVisitaAt: null,
              };
              draft.members.unshift(member);
              if (cobrarAhora) {
                draft.cashRegister.movements.unshift({
                  id: `MOV-${opId}`,
                  gym_id: gymId,
                  fecha: today,
                  hora,
                  tipo: 'membresia',
                  concepto: `Alta ${tarifa} — ${member.nombre}`,
                  metodo: String(payload.metodo || payload.method || 'efectivo').toLowerCase(),
                  montoMXN: monto,
                  memberId: member.id,
                });
              }
            }
          } else if (opType === 'UPDATE_MEMBER' && payload.id) {
            const idx = draft.members.findIndex(
              (m) => m.id === payload.id && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (idx >= 0) {
              const cur = draft.members[idx];
              const currentMs = Date.parse(cur.updated_at || 0) || 0;
              // Last-Write-Wins conflict resolution by updated_at
              if (currentMs > 0 && incomingMs > 0 && incomingMs < currentMs) {
                opResultStatus = 'conflict_stale_ignored';
              } else {
                const rawPin = payload.pinPortal !== undefined ? payload.pinPortal : payload.pin;
                const nextPin =
                  typeof rawPin === 'string' && /^\d{4}$/.test(rawPin.trim())
                    ? rawPin.trim()
                    : cur.pinPortal;
                const cleanPhone =
                  typeof payload.telefono === 'string'
                    ? normalizarTelefono(payload.telefono)
                    : '';
                const phoneTakenByOther =
                  cleanPhone &&
                  filterByGym(draft.members, gymId).some(
                    (m) => m.id !== cur.id && normalizarTelefono(m.telefono) === cleanPhone
                  );

                draft.members[idx] = {
                  ...cur,
                  ...(typeof payload.nombre === 'string' && payload.nombre.trim()
                    ? { nombre: payload.nombre.trim() }
                    : {}),
                  ...(typeof payload.telefono === 'string' && !phoneTakenByOther
                    ? { telefono: cleanPhone || payload.telefono.trim() }
                    : {}),
                  ...(payload.sexo === 'hombre' || payload.sexo === 'mujer'
                    ? { sexo: payload.sexo }
                    : {}),
                  ...(typeof payload.objetivo === 'string' && payload.objetivo.trim()
                    ? { objetivo: payload.objetivo.trim() }
                    : {}),
                  ...(typeof payload.tarifaHabitual === 'string'
                    ? { tarifaHabitual: payload.tarifaHabitual.toLowerCase() }
                    : {}),
                  pinPortal: nextPin,
                  updated_at: incomingUpdatedAt,
                };
              }
            }
          } else if (opType === 'CHECKIN_MEMBER' && payload.memberId) {
            const idx = draft.members.findIndex(
              (m) => m.id === payload.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (idx >= 0) {
              const cur = draft.members[idx];
              const currentMs = Date.parse(cur.updated_at || 0) || 0;
              if (incomingMs >= currentMs) {
                draft.members[idx] = {
                  ...cur,
                  enPiso: true,
                  ultimaVisitaAt: incomingUpdatedAt,
                  updated_at: incomingUpdatedAt,
                };
              }
              if (!Array.isArray(draft.accessLogs)) draft.accessLogs = [];
              const logId = `ACC-${opId}`;
              if (!draft.accessLogs.some((l) => l.id === logId)) {
                draft.accessLogs.unshift({
                  id: logId,
                  gym_id: gymId,
                  fecha: today,
                  hora,
                  memberId: cur.id,
                  memberNombre: cur.nombre,
                  permitido: payload.permitido !== false,
                  metodo: payload.metodo || 'Check-in Offline Sync',
                  motivo: payload.motivo || 'Sincronizado desde cola offline',
                });
                draft.accessLogs = draft.accessLogs.slice(0, 150);
              }
            }
          } else if (opType === 'RENEW_MEMBER' && payload.memberId) {
            const idx = draft.members.findIndex(
              (m) => m.id === payload.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (idx >= 0) {
              const cur = draft.members[idx];
              const tipo = String(payload.tipo || payload.feeType || 'mensualidad').toLowerCase();
              const montoMXN = Number(payload.montoMXN ?? payload.amount) || 750;
              const metodo = String(payload.metodo || payload.method || 'efectivo').toLowerCase();
              const baseDate = cur.fechaVencimiento && cur.fechaVencimiento > today ? cur.fechaVencimiento : today;
              const newExpiry = computeMembershipExpiryISO(baseDate, tipo);
              draft.members[idx] = {
                ...cur,
                tarifaHabitual: tipo,
                montoHabitualMXN: montoMXN,
                fechaVencimiento: newExpiry,
                ultimoPagoFecha: today,
                renovacionesTotales: (cur.renovacionesTotales || 0) + 1,
              };
              draft.cashRegister.movements.unshift({
                id: `MOV-${opId}`,
                gym_id: gymId,
                fecha: today,
                hora,
                tipo: 'membresia',
                concepto: `${tipo.charAt(0).toUpperCase() + tipo.slice(1)} — ${cur.nombre}`,
                metodo,
                montoMXN,
                memberId: cur.id,
              });
            }
          } else if (opType === 'POS_SALE' && Array.isArray(payload.items)) {
            const monto = Number(payload.totalMXN ?? payload.montoMXN) || 0;
            if (monto > 0) {
              draft.cashRegister.movements.unshift({
                id: `POS-${opId}`,
                gym_id: gymId,
                fecha: today,
                hora,
                tipo: 'mostrador',
                concepto: payload.concepto || `Mostrador (${payload.items.length} prod.)`,
                metodo: String(payload.metodo || payload.method || 'efectivo').toLowerCase(),
                montoMXN: monto,
                items: payload.items,
              });
            }
          } else if (opType === 'REGISTER_EXPENSE' && Number(payload.montoMXN) > 0) {
            draft.cashRegister.expenses.unshift({
              id: `GAS-${opId}`,
              gym_id: gymId,
              fecha: today,
              hora,
              concepto: String(payload.concepto || 'Gasto operativo'),
              metodo: String(payload.metodo || 'efectivo').toLowerCase(),
              montoMXN: Number(payload.montoMXN),
            });
          } else if (opType === 'CREATE_PAYMENT_NOTICE' && payload.memberId) {
            if (!Array.isArray(draft.paymentNotices)) draft.paymentNotices = [];
            const existsNotice = payload.id && draft.paymentNotices.some((n) => n.id === payload.id);
            const hasPending = draft.paymentNotices.some(
              (n) =>
                (n.gym_id || DEFAULT_GYM_ID) === gymId &&
                n.memberId === payload.memberId &&
                n.estado === 'pendiente'
            );
            if (!existsNotice && !hasPending) {
              draft.paymentNotices.unshift({
                id: payload.id || `AVP-${opId}`,
                gym_id: gymId,
                memberId: payload.memberId,
                memberNombre: payload.memberNombre || 'Socio',
                telefono: payload.telefono || '',
                cuandoPaga: payload.cuandoPaga || 'Hoy',
                horaLlegada: payload.horaLlegada || '18:00',
                metodoPago: payload.metodoPago === 'Transferencia' ? 'Transferencia' : 'Efectivo',
                tarifa: payload.tarifa || 'Mensualidad',
                montoMXN: Number(payload.montoMXN) || 750,
                estado: 'pendiente',
                createdAt: payload.createdAt || nowIso,
                updated_at: incomingUpdatedAt,
              });
            }
          } else if (opType === 'LOG_MEMBER_WEIGHT' && payload.memberId && Number(payload.pesoKg) > 0) {
            const idx = draft.members.findIndex(
              (m) => m.id === payload.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (idx >= 0) {
              const cur = draft.members[idx];
              const currentMs = Date.parse(cur.updated_at || 0) || 0;
              if (currentMs > 0 && incomingMs > 0 && incomingMs < currentMs) {
                opResultStatus = 'conflict_stale_ignored';
              } else {
                const fecha =
                  typeof payload.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha)
                    ? payload.fecha
                    : today;
                const roundedKg = Math.round(Number(payload.pesoKg) * 10) / 10;
                const existingHist = Array.isArray(cur.pesoHistorial) ? cur.pesoHistorial : [];
                const nextHist = [
                  ...existingHist.filter((w) => w.fecha !== fecha),
                  { fecha, pesoKg: roundedKg, updated_at: incomingUpdatedAt },
                ]
                  .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
                  .slice(-180);
                const estatura = Number(payload.estaturaCm);
                draft.members[idx] = {
                  ...cur,
                  ...(Number.isFinite(estatura) && estatura >= 100 && estatura <= 250
                    ? { estaturaCm: Math.round(estatura) }
                    : {}),
                  pesoHistorial: nextHist,
                  updated_at: incomingUpdatedAt,
                };
              }
            }
          } else if (opType === 'LOG_EXERCISE' && payload.memberId && payload.ejercicio) {
            const idx = draft.members.findIndex(
              (m) => m.id === payload.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (idx >= 0) {
              const cur = draft.members[idx];
              const fecha =
                typeof payload.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha)
                  ? payload.fecha
                  : today;
              const diaKey = String(payload.diaKey || 'lunes').trim().toLowerCase();
              const ejercicio = String(payload.ejercicio || '').trim();
              const status = String(payload.status || 'hecho').trim().toLowerCase();
              const prevLogs = Array.isArray(cur.exerciseLogs) ? [...cur.exerciseLogs] : [];
              const filtered = prevLogs.filter(
                (item) => !(item.fecha === fecha && item.diaKey === diaKey && item.ejercicio === ejercicio)
              );
              if (status === 'hecho' || status === 'saltado') {
                filtered.unshift({
                  uuid: payload.uuid || opId,
                  fecha,
                  diaKey,
                  ejercicio,
                  grupoMuscular: normalizeCanonicalMuscleGroup(payload.grupoMuscular || '', ejercicio),
                  status,
                  updated_at: incomingUpdatedAt,
                });
              }
              draft.members[idx] = {
                ...cur,
                exerciseLogs: filtered.slice(0, 300),
                updated_at: incomingUpdatedAt,
              };
            }
          } else if (opType === 'CREATE_FREQUENCY_REQUEST' && payload.memberId && payload.muscle) {
            if (!Array.isArray(draft.frequencyRequests)) draft.frequencyRequests = [];
            const muscle = normalizeCanonicalMuscleGroup(payload.muscle, '');
            const frequency = Math.min(4, Math.max(2, Number(payload.frequency) || 2));
            const largeMuscles = new Set(['Pierna', 'Pecho', 'Espalda']);
            const isLarge = largeMuscles.has(muscle);
            const wantAuto = Boolean(payload.autoApply) && !(frequency >= 4 && isLarge);
            const mIdx = draft.members.findIndex(
              (m) => m.id === payload.memberId && (m.gym_id || DEFAULT_GYM_ID) === gymId
            );
            if (mIdx >= 0) {
              const cur = draft.members[mIdx];
              if (wantAuto && payload.schedulePatch && typeof payload.schedulePatch === 'object') {
                draft.members[mIdx] = {
                  ...cur,
                  rutinaSemanal: {
                    ...(cur.rutinaSemanal || {}),
                    ...payload.schedulePatch,
                  },
                  frequencyPlan: {
                    muscle,
                    frequency,
                    appliedAt: incomingUpdatedAt,
                    approvedBy: 'Auto-ajuste Offline',
                  },
                  updated_at: incomingUpdatedAt,
                };
              } else {
                const dup = draft.frequencyRequests.some(
                  (r) =>
                    (r.gym_id || DEFAULT_GYM_ID) === gymId &&
                    r.memberId === cur.id &&
                    r.muscle === muscle &&
                    r.estado === 'pendiente'
                );
                if (!dup) {
                  draft.frequencyRequests.unshift({
                    id: payload.id || `FREQ-${opId.slice(-6).toUpperCase()}`,
                    uuid: payload.uuid || opId,
                    gym_id: gymId,
                    memberId: cur.id,
                    memberNombre: cur.nombre,
                    coachAsignado: cur.coachAsignado || payload.coachAsignado || 'Coach General',
                    muscle,
                    frequency,
                    isLargeMuscle: isLarge,
                    warning: String(payload.warning || ''),
                    nota: String(payload.nota || ''),
                    schedulePatch: payload.schedulePatch || null,
                    estado: 'pendiente',
                    createdAt: payload.createdAt || nowIso,
                    updated_at: incomingUpdatedAt,
                  });
                }
              }
            }
          } else if (opType === 'IMPORT_MEMBERS' && Array.isArray(payload.members)) {
            const existingPhones = new Set(
              filterByGym(draft.members, gymId)
                .map((m) => normalizarTelefono(m.telefono || ''))
                .filter(Boolean)
            );
            const existingIds = new Set((draft.members || []).map((m) => m.id));
            for (const raw of payload.members) {
              const cleanName = String(raw?.nombre || '').trim();
              if (!cleanName) continue;
              const cleanPhone = normalizarTelefono(raw.telefono || '');
              if (cleanPhone && existingPhones.has(cleanPhone)) continue;
              const idVal = raw.id && !existingIds.has(raw.id) ? raw.id : `SOC-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`;
              existingIds.add(idVal);
              if (cleanPhone) existingPhones.add(cleanPhone);
              draft.members.unshift({
                ...raw,
                id: idVal,
                gym_id: gymId,
                nombre: cleanName,
                telefono: cleanPhone || '',
                pinPortal: deriveDefaultPortalPin({ ...raw, telefono: cleanPhone || raw.telefono }),
                updated_at: incomingUpdatedAt,
              });
            }
          }

          seenKeys.add(dedupeKey);
          draft.syncedOperationIds.push(dedupeKey);
          if (opResultStatus === 'applied') {
            applied += 1;
          }
          results.push({ operationId: opId, uuid: opId, status: opResultStatus });
        }

        if (draft.syncedOperationIds.length > 1000) {
          draft.syncedOperationIds = draft.syncedOperationIds.slice(-1000);
        }

        return {
          state: draft,
          result: {
            applied,
            skippedDuplicates,
            results,
            members: filterByGym(draft.members, gymId).map((m) => enrichMember(m)),
            paymentNotices: filterByGym(draft.paymentNotices, gymId),
          },
        };
      });

      if (batchOutcome.applied > 0) {
        realtimeAccess?.refreshCandidates?.();
      }

      res.json({ ok: true, gym_id: gymId, ...batchOutcome });
    })
  );

  // GET /api/tenants — List multi-tenant gyms configured in database
  router.get(
    '/tenants',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      res.json({
        ok: true,
        activeGymId: resolveGymId(req, data),
        gyms: data.gyms || [],
      });
    })
  );

  // POST /api/tenants — Create a new isolated gym tenant (for SaaS multi-gym management)
  router.post(
    '/tenants',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const nombreGym = typeof body.nombreGym === 'string' ? body.nombreGym.trim() : '';
      if (!nombreGym) {
        throw new AppError('El nombre del gimnasio es obligatorio.', 400, 'MISSING_GYM_NAME');
      }
      const rawSlug = nombreGym
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const gymId =
        (typeof body.gym_id === 'string' && body.gym_id.trim()) ||
        `gym-${rawSlug || Date.now().toString().slice(-4)}`;

      const created = await store.update((draft) => {
        if (!Array.isArray(draft.gyms)) draft.gyms = [];
        if (draft.gyms.some((g) => g.gym_id === gymId)) {
          throw new AppError(`El gimnasio "${gymId}" ya existe.`, 409, 'DUPLICATE_GYM');
        }
        const tenant = {
          gym_id: gymId,
          nombreGym,
          whatsappNumero: typeof body.whatsappNumero === 'string' ? body.whatsappNumero.trim() : '',
          planSaas: body.planSaas || 'pro',
          createdAt: new Date().toISOString(),
        };
        draft.gyms.push(tenant);
        return { state: draft, result: tenant };
      });

      res.status(201).json({ ok: true, gym: created });
    })
  );

  return router;
}

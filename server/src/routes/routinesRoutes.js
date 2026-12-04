import { Router } from 'express';
import { store } from '../db/store.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { filterByGym, resolveGymId } from '../utils/tenant.js';
import {
  BLOCK_TYPE_LABELS,
  TIME_SLOTS,
  buildManualCoachRoutine,
  computeMachineSaturation,
  findSwapAlternatives,
  generateAntiSaturationRoutine,
  inferCurrentTimeSlot,
} from '../utils/routineEngine.js';

function canEditCoachRoutinesReq(req) {
  const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
  const canCoachHeader = String(req.headers['x-user-can-coach'] || '').toLowerCase() === 'true';
  return roleHeader === 'admin' || roleHeader === 'coach' || canCoachHeader;
}

const VALID_MACHINE_STATES = new Set(['activa', 'mantenimiento', 'baja']);

export function createRoutinesRouter() {
  const router = Router();

  // GET /api/machines?franjaHoraria=pico
  router.get(
    '/machines',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const slot = TIME_SLOTS[req.query.franjaHoraria]
        ? req.query.franjaHoraria
        : inferCurrentTimeSlot();

      const machines = filterByGym(data.machines || [], gymId).map((m) =>
        computeMachineSaturation(m, slot)
      );
      res.json({
        ok: true,
        gym_id: gymId,
        franjaHoraria: slot,
        machines,
      });
    })
  );

  // POST /api/machines
  router.post(
    '/machines',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
      if (!nombre) {
        throw new AppError('El nombre de la máquina es obligatorio.', 400, 'MISSING_MACHINE_NAME');
      }

      const estado = body.estado ? String(body.estado).toLowerCase() : 'activa';
      if (!VALID_MACHINE_STATES.has(estado)) {
        throw new AppError(
          'estado debe ser "activa", "mantenimiento" o "baja".',
          400,
          'INVALID_MACHINE_STATE'
        );
      }

      const ocupacion = Math.min(100, Math.max(0, Number(body.ocupacionEstimada ?? 35)));
      const totalUnits = Math.max(1, Math.round(Number(body.unidadesTotales ?? body.unidadesDisponibles ?? 1)));
      const availUnits = Math.min(
        totalUnits,
        Math.max(0, Math.round(Number(body.unidadesDisponibles ?? totalUnits)))
      );

      const machine = await store.update((draft) => {
        const created = {
          id: `MAC-${Date.now().toString().slice(-4)}`,
          nombre,
          grupoMuscular: typeof body.grupoMuscular === 'string' ? body.grupoMuscular : 'Pecho',
          patronMovimiento:
            typeof body.patronMovimiento === 'string' ? body.patronMovimiento : 'Empuje Horizontal',
          unidadesTotales: totalUnits,
          unidadesDisponibles: estado === 'activa' ? availUnits : 0,
          ocupacionEstimada: ocupacion,
          zona: typeof body.zona === 'string' ? body.zona : 'Máquinas Guiadas',
          estado,
          alternativaId: typeof body.alternativaId === 'string' ? body.alternativaId.trim() : '',
        };
        draft.machines.unshift(created);
        return { state: draft, result: created };
      });

      res.status(201).json({ ok: true, machine });
    })
  );

  // PATCH /api/machines/:id
  router.patch(
    '/machines/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const body = req.body || {};

      if (body.estado !== undefined && !VALID_MACHINE_STATES.has(String(body.estado).toLowerCase())) {
        throw new AppError(
          'estado debe ser "activa", "mantenimiento" o "baja".',
          400,
          'INVALID_MACHINE_STATE'
        );
      }

      const updated = await store.update((draft) => {
        const idx = draft.machines.findIndex((m) => m.id === id);
        if (idx === -1) {
          throw new AppError(`Máquina no encontrada: ${id}`, 404, 'MACHINE_NOT_FOUND');
        }

        const next = { ...draft.machines[idx] };
        if (typeof body.nombre === 'string' && body.nombre.trim()) next.nombre = body.nombre.trim();
        if (typeof body.grupoMuscular === 'string') next.grupoMuscular = body.grupoMuscular;
        if (typeof body.patronMovimiento === 'string') next.patronMovimiento = body.patronMovimiento;
        if (typeof body.zona === 'string') next.zona = body.zona;
        if (typeof body.alternativaId === 'string') next.alternativaId = body.alternativaId.trim();

        if (body.unidadesTotales !== undefined) {
          next.unidadesTotales = Math.max(1, Math.round(Number(body.unidadesTotales) || 1));
        }
        const maxUnits = next.unidadesTotales || Math.max(1, next.unidadesDisponibles || 1);
        next.unidadesTotales = maxUnits;

        if (body.unidadesDisponibles !== undefined) {
          next.unidadesDisponibles = Math.min(
            maxUnits,
            Math.max(0, Math.round(Number(body.unidadesDisponibles) || 0))
          );
        }

        if (body.estado !== undefined) {
          next.estado = String(body.estado).toLowerCase();
          if (next.estado === 'activa' && (next.unidadesDisponibles || 0) === 0 && body.unidadesDisponibles === undefined) {
            next.unidadesDisponibles = maxUnits;
          }
        } else if (typeof body.activa === 'boolean') {
          next.estado = body.activa ? 'activa' : 'mantenimiento';
        }

        if (body.ocupacionEstimada !== undefined) {
          next.ocupacionEstimada = Math.min(
            100,
            Math.max(0, Math.round(Number(body.ocupacionEstimada) || 0))
          );
        }

        draft.machines[idx] = next;
        return { state: draft, result: next };
      });

      res.json({ ok: true, machine: updated });
    })
  );

  // DELETE /api/machines/:id
  router.delete(
    '/machines/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;

      const deleted = await store.update((draft) => {
        const idx = draft.machines.findIndex((m) => m.id === id);
        if (idx === -1) {
          throw new AppError(`Máquina no encontrada: ${id}`, 404, 'MACHINE_NOT_FOUND');
        }

        const [removed] = draft.machines.splice(idx, 1);
        // Clean up any alternativaId pointing to the deleted machine
        draft.machines = draft.machines.map((m) =>
          m.alternativaId === id ? { ...m, alternativaId: '' } : m
        );

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'BAJA_EQUIPO',
          detalle: `Equipo eliminado del inventario: ${removed.nombre} (${removed.id})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: removed };
      });

      res.json({ ok: true, deleted });
    })
  );

  // POST /api/routines/generate
  router.post(
    '/routines/generate',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const data = await store.read();

      let objetivo = body.objetivo || 'hipertrofia';
      let nivel = body.nivel || 'intermedio';
      let sexo = body.sexo === 'mujer' ? 'mujer' : 'hombre';
      let memberSchedule = body.memberSchedule;

      if (body.memberId) {
        const member = data.members.find((m) => m.id === body.memberId);
        if (!member) {
          throw new AppError(`Socio no encontrado: ${body.memberId}`, 404, 'MEMBER_NOT_FOUND');
        }
        objetivo = body.objetivo || member.objetivo || objetivo;
        nivel = body.nivel || member.nivel || nivel;
        sexo = body.sexo || member.sexo || sexo;
        memberSchedule = memberSchedule || member.rutinaSemanal;
      }

      const rutina = generateAntiSaturationRoutine({
        machines: data.machines,
        objetivo,
        nivel,
        franjaHoraria: body.franjaHoraria,
        sexo,
        diaSemana: body.diaSemana,
        plantillasRutina: data.gym?.plantillasRutina,
        memberSchedule,
        gruposDia: body.gruposDia,
        rotationIndex: Number(body.rotationIndex ?? body.rotacion ?? 0) || 0,
      });

      res.json({ ok: true, rutina });
    })
  );

  // POST /api/routines/swap
  router.post(
    '/routines/swap',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const maquinaActualId = body.maquinaActualId;
      if (!maquinaActualId) {
        throw new AppError(
          'El campo maquinaActualId es obligatorio.',
          400,
          'MISSING_MACHINE_ID'
        );
      }

      const data = await store.read();
      const swapResult = findSwapAlternatives({
        machines: data.machines,
        maquinaActualId,
        franjaHoraria: body.franjaHoraria,
        limit: Math.min(5, Math.max(1, Number(body.limit) || 2)),
        gruposDia: Array.isArray(body.gruposDia) ? body.gruposDia : null,
      });

      res.json({ ok: true, ...swapResult });
    })
  );

  // POST /api/routines/manual
  router.post(
    '/routines/manual',
    asyncHandler(async (req, res) => {
      if (!canEditCoachRoutinesReq(req)) {
        throw new AppError(
          'Permiso denegado: solo Admin o usuario con permiso de Coach puede armar rutinas manuales.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const body = req.body || {};
      const bloquesInput = Array.isArray(body.bloques) ? body.bloques : [];
      if (bloquesInput.length === 0) {
        throw new AppError('Agrega al menos un bloque de ejercicios.', 400, 'EMPTY_BLOCKS');
      }

      const titulo =
        typeof body.titulo === 'string' && body.titulo.trim()
          ? body.titulo.trim()
          : 'Rutina Manual del Coach';
      const coachNombre =
        typeof body.coachNombre === 'string' && body.coachNombre.trim()
          ? body.coachNombre.trim()
          : typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim()
          ? req.headers['x-user-name'].trim()
          : 'Coach Principal';

      const result = await store.update((draft) => {
        const machineById = new Map((draft.machines || []).map((m) => [m.id, m]));
        const cleanBlocks = bloquesInput.map((blk, i) => {
          const tipo = BLOCK_TYPE_LABELS[blk.tipo] ? blk.tipo : 'individual';
          const items = Array.isArray(blk.ejercicios) ? blk.ejercicios : [];

          if (tipo === 'individual' && items.length < 1) {
            throw new AppError('Cada ejercicio individual requiere 1 máquina.', 400, 'INVALID_BLOCK_SIZE');
          }
          if (tipo === 'biserie' && items.length !== 2) {
            throw new AppError('Una Biserie debe incluir exactamente 2 ejercicios.', 400, 'INVALID_BLOCK_SIZE');
          }
          if (tipo === 'triserie' && items.length !== 3) {
            throw new AppError('Una Triserie debe incluir exactamente 3 ejercicios.', 400, 'INVALID_BLOCK_SIZE');
          }
          if (tipo === 'circuito' && items.length < 4) {
            throw new AppError('Un Circuito debe incluir 4 o más ejercicios.', 400, 'INVALID_BLOCK_SIZE');
          }

          const cleanEjercicios = items.map((item) => {
            const mId = item.machineId || item.id;
            const machine = machineById.get(mId);
            if (!machine) {
              throw new AppError(`Máquina inexistente en inventario: ${mId}`, 400, 'MACHINE_NOT_FOUND');
            }
            const unidades = machine.unidadesDisponibles ?? machine.unidadesTotales ?? 1;
            if (machine.estado !== 'activa' || Number(unidades) <= 0) {
              throw new AppError(
                `Solo se permiten máquinas activas en inventario: ${machine.nombre} está fuera de servicio.`,
                400,
                'MACHINE_INACTIVE'
              );
            }
            return {
              machineId: machine.id,
              machineNombre: machine.nombre,
              grupoMuscular: machine.grupoMuscular,
            };
          });

          return {
            id: blk.id || `BLK-${Date.now().toString().slice(-4)}-${i + 1}`,
            tipo,
            series: Math.max(1, Number(blk.series) || 3),
            reps: typeof blk.reps === 'string' && blk.reps.trim() ? blk.reps.trim() : '10-12 reps',
            descansoSeg: Math.max(0, Number(blk.descansoSeg) || 60),
            ejercicios: cleanEjercicios,
          };
        });

        const manualObj = {
          id: body.id || `RUT-MAN-${Date.now().toString().slice(-6)}`,
          titulo,
          dayKey: body.dayKey || null,
          coachNombre,
          updatedAt: new Date().toISOString(),
          bloques: cleanBlocks,
        };

        let savedMember = null;
        if (body.memberId) {
          const idx = draft.members.findIndex((m) => m.id === body.memberId);
          if (idx === -1) {
            throw new AppError(`Socio no encontrado: ${body.memberId}`, 404, 'MEMBER_NOT_FOUND');
          }
          draft.members[idx] = {
            ...draft.members[idx],
            rutinaManual: manualObj,
            coachAsignado: coachNombre,
          };
          savedMember = draft.members[idx];
        }

        if (body.guardarComoPlantilla || !body.memberId) {
          const list = Array.isArray(draft.gym.plantillasManualesCoach)
            ? [...draft.gym.plantillasManualesCoach]
            : [];
          const existingIdx = list.findIndex((p) => p.id === manualObj.id);
          if (existingIdx >= 0) list[existingIdx] = manualObj;
          else list.unshift(manualObj);
          draft.gym.plantillasManualesCoach = list.slice(0, 30);
        }

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'RUTINA_COACH_MANUAL',
          detalle: `${manualObj.titulo} · Por Coach ${coachNombre}${savedMember ? ` (${savedMember.nombre})` : ' (Plantilla)'}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        const preview = buildManualCoachRoutine({
          manualRoutine: manualObj,
          machines: draft.machines,
          fallbackCoachNombre: coachNombre,
        });

        return {
          state: draft,
          result: {
            rutinaManual: manualObj,
            preview,
            memberId: savedMember?.id || null,
            plantillasManualesCoach: draft.gym.plantillasManualesCoach || [],
          },
        };
      });

      res.json({ ok: true, ...result });
    })
  );

  return router;
}

import { Router } from 'express';
import { store } from '../db/store.js';
import { normalizeOpeningDays } from '../utils/attendanceUtils.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { filterByGym, resolveGymId } from '../utils/tenant.js';
import {
  openPhysicalTurnstile,
  recordTurnstileHardwareError,
} from '../utils/turnstileSerial.js';

const VALID_WHATSAPP_MODES = new Set(['manual_link', 'auto_api']);
const VALID_EXIT_MODES = new Set(['boton', 'huella']);
const VALID_THEMES = new Set(['blanco-negro', 'rojo', 'azul', 'verde', 'gris']);
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const VALID_TEXT_MODES = new Set(['auto', '#FFFFFF', '#0A0A0A']);
const VALID_OVERLAY_TYPES = new Set(['oscuro', 'claro']);
const VALID_LOGO_POSITIONS = new Set(['esquina', 'grande']);

export function createGymRouter({ serialPortClass } = {}) {
  const router = Router();

  router.get(
    '/gym',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      res.json({ ok: true, gym: data.gym });
    })
  );

  router.patch(
    '/gym',
    asyncHandler(async (req, res) => {
      const body = req.body || {};

      if (body.modoEnvioWhatsapp !== undefined && !VALID_WHATSAPP_MODES.has(body.modoEnvioWhatsapp)) {
        throw new AppError(
          'modoEnvioWhatsapp debe ser "manual_link" o "auto_api".',
          400,
          'INVALID_WHATSAPP_MODE'
        );
      }

      if (body.modoSalida !== undefined && !VALID_EXIT_MODES.has(body.modoSalida)) {
        throw new AppError('modoSalida debe ser "boton" o "huella".', 400, 'INVALID_EXIT_MODE');
      }

      if (body.colorTema !== undefined && !VALID_THEMES.has(body.colorTema)) {
        throw new AppError(
          'colorTema debe ser "blanco-negro", "rojo", "azul", "verde" o "gris".',
          400,
          'INVALID_THEME'
        );
      }

      if (body.capacidadMaxima !== undefined) {
        const cap = Number(body.capacidadMaxima);
        if (!Number.isFinite(cap) || cap < 1) {
          throw new AppError('capacidadMaxima debe ser un número mayor a 0.', 400, 'INVALID_CAPACITY');
        }
      }

      const updatedGym = await store.update((draft) => {
        if (typeof body.nombreGym === 'string' && body.nombreGym.trim()) {
          draft.gym.nombreGym = body.nombreGym.trim();
        }
        if (typeof body.whatsappNumero === 'string') {
          draft.gym.whatsappNumero = body.whatsappNumero.trim();
        }
        if (body.modoEnvioWhatsapp !== undefined) {
          draft.gym.modoEnvioWhatsapp = body.modoEnvioWhatsapp;
        }
        if (body.modoSalida !== undefined) {
          draft.gym.modoSalida = body.modoSalida;
        }
        if (body.colorTema !== undefined) {
          draft.gym.colorTema = body.colorTema;
        }
        if (body.coloresPorZona && typeof body.coloresPorZona === 'object') {
          const prevZones = draft.gym.coloresPorZona || {
            headerBg: '#FFFFFF',
            headerText: 'auto',
            buttonBg: '#0A0A0A',
            buttonText: 'auto',
            accentColor: '#0A0A0A',
          };
          const nextZones = { ...prevZones };
          for (const key of ['headerBg', 'buttonBg', 'accentColor']) {
            if (body.coloresPorZona[key] !== undefined) {
              const val = String(body.coloresPorZona[key]).trim();
              if (!HEX_COLOR_RE.test(val)) {
                throw new AppError(`Color HEX inválido para ${key}: ${val}`, 400, 'INVALID_HEX_COLOR');
              }
              nextZones[key] = val.toUpperCase();
            }
          }
          for (const key of ['headerText', 'buttonText']) {
            if (body.coloresPorZona[key] !== undefined) {
              const val = String(body.coloresPorZona[key]).trim();
              if (!VALID_TEXT_MODES.has(val)) {
                throw new AppError(`Modo de texto inválido para ${key}.`, 400, 'INVALID_TEXT_COLOR');
              }
              nextZones[key] = val;
            }
          }
          draft.gym.coloresPorZona = nextZones;
        }
        if (body.monitor2Config && typeof body.monitor2Config === 'object') {
          const prevM2 = draft.gym.monitor2Config || {
            imagenFondo: '',
            overlayTipo: 'oscuro',
            overlayOpacidad: 0.6,
            logoPosicion: 'esquina',
          };
          const nextM2 = { ...prevM2 };
          if (typeof body.monitor2Config.imagenFondo === 'string') {
            nextM2.imagenFondo = body.monitor2Config.imagenFondo.trim();
          }
          if (body.monitor2Config.overlayTipo !== undefined) {
            if (!VALID_OVERLAY_TYPES.has(body.monitor2Config.overlayTipo)) {
              throw new AppError('overlayTipo debe ser "oscuro" o "claro".', 400, 'INVALID_OVERLAY_TYPE');
            }
            nextM2.overlayTipo = body.monitor2Config.overlayTipo;
          }
          if (body.monitor2Config.overlayOpacidad !== undefined) {
            const op = Number(body.monitor2Config.overlayOpacidad);
            if (!Number.isFinite(op) || op < 0 || op > 0.95) {
              throw new AppError('overlayOpacidad debe estar entre 0 y 0.95.', 400, 'INVALID_OPACITY');
            }
            nextM2.overlayOpacidad = Number(op.toFixed(2));
          }
          if (body.monitor2Config.logoPosicion !== undefined) {
            if (!VALID_LOGO_POSITIONS.has(body.monitor2Config.logoPosicion)) {
              throw new AppError('logoPosicion debe ser "esquina" o "grande".', 400, 'INVALID_LOGO_POS');
            }
            nextM2.logoPosicion = body.monitor2Config.logoPosicion;
          }
          if (typeof body.monitor2Config.ubicacion === 'string') {
            nextM2.ubicacion = body.monitor2Config.ubicacion.trim().slice(0, 120);
          }
          if (typeof body.monitor2Config.subtituloAutorizado === 'string') {
            nextM2.subtituloAutorizado = body.monitor2Config.subtituloAutorizado.trim().slice(0, 120);
          }
          if (typeof body.monitor2Config.subtituloBienvenida === 'string') {
            nextM2.subtituloBienvenida = body.monitor2Config.subtituloBienvenida.trim().slice(0, 140);
          }
          if (body.monitor2Config.autoLimpiarSegundos !== undefined) {
            const secs = Number(body.monitor2Config.autoLimpiarSegundos);
            if (!Number.isFinite(secs) || secs < 0 || secs > 120) {
              throw new AppError('autoLimpiarSegundos debe estar entre 0 y 120.', 400, 'INVALID_AUTO_CLEAR');
            }
            nextM2.autoLimpiarSegundos = Math.round(secs);
          }
          draft.gym.monitor2Config = nextM2;
          const reqGymId = resolveGymId(req, draft);
          if (Array.isArray(draft.gyms)) {
            draft.gyms = draft.gyms.map((g) =>
              g.gym_id === reqGymId ? { ...g, monitor2Config: nextM2 } : g
            );
          }
        }
        if (typeof body.logoUrl === 'string') {
          draft.gym.logoUrl = body.logoUrl.trim();
        }
        if (body.capacidadMaxima !== undefined) {
          draft.gym.capacidadMaxima = Math.round(Number(body.capacidadMaxima));
        }
        if (body.preciosPlanes && typeof body.preciosPlanes === 'object') {
          const prevPrices = draft.gym.preciosPlanes || { mensualidad: 750, semana: 260, visita: 90 };
          const nextPrices = { ...prevPrices };
          for (const key of ['mensualidad', 'semana', 'visita']) {
            if (body.preciosPlanes[key] !== undefined) {
              const val = Number(body.preciosPlanes[key]);
              if (!Number.isFinite(val) || val <= 0) {
                throw new AppError(`Precio inválido para ${key}.`, 400, 'INVALID_PLAN_PRICE');
              }
              nextPrices[key] = Math.round(val);
            }
          }
          draft.gym.preciosPlanes = nextPrices;
        }
        if (body.plantillasRutina && typeof body.plantillasRutina === 'object') {
          const prev = draft.gym.plantillasRutina || { hombre: {}, mujer: {} };
          draft.gym.plantillasRutina = {
            hombre: {
              ...(prev.hombre || {}),
              ...(body.plantillasRutina.hombre || {}),
            },
            mujer: {
              ...(prev.mujer || {}),
              ...(body.plantillasRutina.mujer || {}),
            },
          };
        }
        if (body.usbReader && typeof body.usbReader === 'object') {
          const prevUsb = draft.gym.usbReader || {
            puerto: 'AUTO',
            conectado: true,
            estado: 'conectado',
            ultimaPruebaAt: null,
            mensaje: '',
          };
          const cleanPort =
            typeof body.usbReader.puerto === 'string' && body.usbReader.puerto.trim()
              ? body.usbReader.puerto.trim().slice(0, 40)
              : prevUsb.puerto;
          draft.gym.usbReader = {
            ...prevUsb,
            puerto: cleanPort,
            conectado:
              typeof body.usbReader.conectado === 'boolean'
                ? body.usbReader.conectado
                : prevUsb.conectado,
            estado:
              typeof body.usbReader.estado === 'string'
                ? body.usbReader.estado
                : prevUsb.estado,
            ultimaPruebaAt:
              body.usbReader.ultimaPruebaAt !== undefined
                ? body.usbReader.ultimaPruebaAt
                : prevUsb.ultimaPruebaAt,
            mensaje:
              typeof body.usbReader.mensaje === 'string'
                ? body.usbReader.mensaje
                : prevUsb.mensaje,
          };
        }
        if (body.turnstileUsb && typeof body.turnstileUsb === 'object') {
          const prevTurn = draft.gym.turnstileUsb || {
            puerto: 'AUTO',
            baudRate: 9600,
            ventanaSegundos: 5,
            conectado: false,
            estado: 'sin_probar',
            modoSimulacion: false,
            ultimaPruebaAt: null,
            mensaje: '',
          };
          const cleanPort =
            typeof body.turnstileUsb.puerto === 'string' && body.turnstileUsb.puerto.trim()
              ? body.turnstileUsb.puerto.trim().slice(0, 40)
              : prevTurn.puerto;
          const nextBaud =
            body.turnstileUsb.baudRate !== undefined
              ? Math.max(300, Math.round(Number(body.turnstileUsb.baudRate) || 9600))
              : prevTurn.baudRate || 9600;
          const nextSeconds =
            body.turnstileUsb.ventanaSegundos !== undefined
              ? Math.min(30, Math.max(1, Math.round(Number(body.turnstileUsb.ventanaSegundos) || 5)))
              : prevTurn.ventanaSegundos || 5;
          draft.gym.turnstileUsb = {
            ...prevTurn,
            puerto: cleanPort,
            baudRate: nextBaud,
            ventanaSegundos: nextSeconds,
            conectado:
              typeof body.turnstileUsb.conectado === 'boolean'
                ? body.turnstileUsb.conectado
                : prevTurn.conectado,
            estado:
              typeof body.turnstileUsb.estado === 'string'
                ? body.turnstileUsb.estado
                : prevTurn.estado || 'sin_probar',
            modoSimulacion: false,
            ultimaPruebaAt:
              body.turnstileUsb.ultimaPruebaAt !== undefined
                ? body.turnstileUsb.ultimaPruebaAt
                : prevTurn.ultimaPruebaAt,
            mensaje:
              typeof body.turnstileUsb.mensaje === 'string'
                ? body.turnstileUsb.mensaje
                : `Controlador de torniquete configurado en ${cleanPort} (${nextBaud} baud · ${nextSeconds}s).`,
          };
          if (draft.gym.torniquete) {
            draft.gym.torniquete.puertoUsb = cleanPort;
            draft.gym.torniquete.ventanaSegundos = nextSeconds;
          }
        }
        if (typeof body.coachPrincipal === 'string' && body.coachPrincipal.trim()) {
          draft.gym.coachPrincipal = body.coachPrincipal.trim();
        }
        if (Array.isArray(body.plantillasManualesCoach)) {
          draft.gym.plantillasManualesCoach = body.plantillasManualesCoach;
        }
        if (body.horarioOperacion && typeof body.horarioOperacion === 'object') {
          draft.gym.horarioOperacion = {
            apertura: /^\d{2}:\d{2}$/.test(body.horarioOperacion.apertura || '')
              ? body.horarioOperacion.apertura
              : draft.gym.horarioOperacion?.apertura || '06:00',
            cierre: /^\d{2}:\d{2}$/.test(body.horarioOperacion.cierre || '')
              ? body.horarioOperacion.cierre
              : draft.gym.horarioOperacion?.cierre || '22:00',
          };
        }
        if (body.diasApertura && typeof body.diasApertura === 'object') {
          const normalizedDays = normalizeOpeningDays({
            ...(draft.gym.diasApertura || {}),
            ...body.diasApertura,
          });
          draft.gym.diasApertura = normalizedDays;
          const reqGymId = resolveGymId(req, draft);
          if (Array.isArray(draft.gyms)) {
            draft.gyms = draft.gyms.map((g) =>
              g.gym_id === reqGymId ? { ...g, diasApertura: normalizedDays } : g
            );
          }
        }
        if (Array.isArray(body.frasesMotivacionales)) {
          const cleanQuotes = body.frasesMotivacionales
            .filter((q) => q && typeof q.texto === 'string' && q.texto.trim())
            .map((q, idx) => ({
              id: q.id || `Q-${Date.now()}-${idx}`,
              texto: q.texto.trim().slice(0, 220),
              autor: typeof q.autor === 'string' ? q.autor.trim().slice(0, 60) : '',
              activa: q.activa !== false,
            }));
          draft.gym.frasesMotivacionales = cleanQuotes;
          const reqGymId = resolveGymId(req, draft);
          if (Array.isArray(draft.gyms)) {
            draft.gyms = draft.gyms.map((g) =>
              g.gym_id === reqGymId ? { ...g, frasesMotivacionales: cleanQuotes } : g
            );
          }
        }
        if (body.recomendacionesObjetivo && typeof body.recomendacionesObjetivo === 'object') {
          const mergedExtras = {
            ...(draft.gym.recomendacionesObjetivo || {}),
            perder_grasa:
              typeof body.recomendacionesObjetivo.perder_grasa === 'string'
                ? body.recomendacionesObjetivo.perder_grasa.trim().slice(0, 300)
                : draft.gym.recomendacionesObjetivo?.perder_grasa || '',
            ganar_musculo:
              typeof body.recomendacionesObjetivo.ganar_musculo === 'string'
                ? body.recomendacionesObjetivo.ganar_musculo.trim().slice(0, 300)
                : draft.gym.recomendacionesObjetivo?.ganar_musculo || '',
            mantenimiento:
              typeof body.recomendacionesObjetivo.mantenimiento === 'string'
                ? body.recomendacionesObjetivo.mantenimiento.trim().slice(0, 300)
                : draft.gym.recomendacionesObjetivo?.mantenimiento || '',
          };
          draft.gym.recomendacionesObjetivo = mergedExtras;
          const reqGymId = resolveGymId(req, draft);
          if (Array.isArray(draft.gyms)) {
            draft.gyms = draft.gyms.map((g) =>
              g.gym_id === reqGymId ? { ...g, recomendacionesObjetivo: mergedExtras } : g
            );
          }
        }

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'CONFIG_GYM_ACTUALIZADA',
          detalle: `Configuración actualizada (${draft.gym.nombreGym} · ${draft.gym.colorTema})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: draft.gym };
      });

      res.json({ ok: true, gym: updatedGym });
    })
  );

  router.post(
    '/torniquete/abrir',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const origen = body.origen === 'automatico' ? 'automatico' : 'manual';
      const motivo =
        typeof body.motivo === 'string' && body.motivo.trim()
          ? body.motivo.trim()
          : origen === 'manual'
          ? 'Apertura manual desde recepción'
          : 'Apertura automática por validación';

      const currentData = await store.read();
      const turnstileCfg = currentData.gym.turnstileUsb || {
        puerto: 'AUTO',
        baudRate: 9600,
        ventanaSegundos: 5,
      };
      const effectiveSeconds =
        body.ventanaSegundos !== undefined
          ? Math.min(30, Math.max(1, Math.round(Number(body.ventanaSegundos) || 5)))
          : Math.min(30, Math.max(1, Math.round(Number(turnstileCfg.ventanaSegundos) || 5)));
      const activePort =
        typeof body.puertoUsb === 'string' && body.puertoUsb.trim()
          ? body.puertoUsb.trim()
          : turnstileCfg.puerto || 'AUTO';
      const baudRate =
        body.baudRate !== undefined
          ? Math.max(300, Math.round(Number(body.baudRate) || 9600))
          : Math.max(300, Math.round(Number(turnstileCfg.baudRate) || 9600));

      let serialRes;
      try {
        serialRes = await openPhysicalTurnstile({
          puerto: activePort,
          baudRate,
          pulseMs: Number(body.pulseMs) || 600,
          ...(serialPortClass ? { SerialPortImpl: serialPortClass } : {}),
        });
      } catch (err) {
        const osMsg = err?.message || 'Error al abrir puerto serial del torniquete.';
        await recordTurnstileHardwareError(store, {
          puerto: activePort,
          baudRate,
          ventanaSegundos: effectiveSeconds,
          osMsg,
        });
        throw new AppError(osMsg, 502, 'SERIAL_PORT_ERROR', {
          puerto: activePort,
          baudRate,
        });
      }

      const result = await store.update((draft) => {
        const nowIso = new Date().toISOString();
        const pulseMs = serialRes.pulseMs || 600;
        const cierraEn = new Date(Date.now() + pulseMs).toISOString();

        draft.gym.turnstileUsb = {
          ...(draft.gym.turnstileUsb || {}),
          puerto: serialRes.puerto,
          baudRate: serialRes.baudRate,
          ventanaSegundos: effectiveSeconds,
          pulseMs,
          conectado: true,
          estado: 'conectado',
          modoSimulacion: false,
          ultimaPruebaAt: nowIso,
          mensaje: `Pulso rápido (${pulseMs}ms) enviado por ${serialRes.puerto} a ${serialRes.baudRate} baudios.`,
        };

        draft.gym.torniquete = {
          estado: 'pulso_enviado',
          puertoUsb: serialRes.puerto,
          baudRate: serialRes.baudRate,
          pulseMs,
          modoSimulacion: false,
          pulsoEnviado: true,
          señales: serialRes.señales,
          origenUltimaApertura: origen,
          motivoUltimaApertura: motivo,
          ultimaAperturaAt: nowIso,
          cierraEnAt: cierraEn,
          ventanaSegundos: effectiveSeconds,
          totalAperturasHoy: (draft.gym.torniquete?.totalAperturasHoy || 0) + 1,
        };

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'TORNIQUETE_ABIERTO',
          detalle: `${origen.toUpperCase()} (pulso ${pulseMs}ms · ${serialRes.puerto} @ ${serialRes.baudRate}) — ${motivo}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: draft.gym.torniquete };
      });

      res.json({
        ok: true,
        torniquete: result,
        pulseMs: result.pulseMs,
        mensaje: `Pulso rápido (${result.pulseMs}ms) enviado a ${serialRes.puerto}.`,
      });
    })
  );

  // ---------------- USERS & ROLES ----------------
  router.get(
    '/users',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      res.json({ ok: true, gym_id: gymId, users: filterByGym(data.users || [], gymId) });
    })
  );

  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError('Solo Admin puede crear usuarios.', 403, 'FORBIDDEN_ROLE');
      }
      const body = req.body || {};
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
      const validRoles = new Set(['Admin', 'Encargado', 'Coach', 'Trabajador']);
      const rol = validRoles.has(body.rol) ? body.rol : 'Trabajador';
      const pin = typeof body.pin === 'string' && body.pin.trim() ? body.pin.trim().slice(0, 8) : '0000';
      if (!nombre) {
        throw new AppError('El nombre de usuario es obligatorio.', 400, 'MISSING_USER_NAME');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const created = await store.update((draft) => {
        if (!Array.isArray(draft.users)) draft.users = [];
        const user = {
          id: body.id || `USR-${Date.now().toString().slice(-4)}`,
          gym_id: gymId,
          nombre,
          rol,
          pin,
          activo: body.activo !== false,
          permisos: {
            editarRutinasCoach:
              rol === 'Admin' ||
              rol === 'Encargado' ||
              rol === 'Coach' ||
              Boolean(body.permisos?.editarRutinasCoach),
            atiendeRecepcion:
              rol === 'Admin' ||
              rol === 'Encargado' ||
              rol === 'Trabajador' ||
              Boolean(body.permisos?.atiendeRecepcion),
            supervisarTurnos: rol === 'Admin' || rol === 'Encargado',
            eliminarHistorial: rol === 'Admin',
          },
        };
        draft.users.push(user);
        return { state: draft, result: user };
      });

      res.status(201).json({ ok: true, user: created });
    })
  );

  router.patch(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError('Solo Admin puede modificar roles.', 403, 'FORBIDDEN_ROLE');
      }
      const { id } = req.params;
      const body = req.body || {};

      const updated = await store.update((draft) => {
        if (!Array.isArray(draft.users)) draft.users = [];
        const idx = draft.users.findIndex((u) => u.id === id);
        if (idx === -1) {
          throw new AppError(`Usuario no encontrado: ${id}`, 404, 'USER_NOT_FOUND');
        }
        const next = { ...draft.users[idx] };
        if (typeof body.nombre === 'string' && body.nombre.trim()) next.nombre = body.nombre.trim();
        if (['Admin', 'Encargado', 'Coach', 'Trabajador'].includes(body.rol)) {
          next.rol = body.rol;
        }
        if (typeof body.pin === 'string' && body.pin.trim()) next.pin = body.pin.trim().slice(0, 8);
        if (typeof body.activo === 'boolean') next.activo = body.activo;
        next.permisos = {
          editarRutinasCoach:
            next.rol === 'Admin' ||
            next.rol === 'Encargado' ||
            next.rol === 'Coach' ||
            Boolean(body.permisos?.editarRutinasCoach ?? next.permisos?.editarRutinasCoach),
          atiendeRecepcion:
            next.rol === 'Admin' ||
            next.rol === 'Encargado' ||
            next.rol === 'Trabajador' ||
            Boolean(body.permisos?.atiendeRecepcion ?? next.permisos?.atiendeRecepcion),
          supervisarTurnos: next.rol === 'Admin' || next.rol === 'Encargado',
          eliminarHistorial: next.rol === 'Admin',
        };

        const adminCount = draft.users.filter((u, i) =>
          i === idx ? next.rol === 'Admin' && next.activo !== false : u.rol === 'Admin' && u.activo !== false
        ).length;
        if (adminCount === 0) {
          throw new AppError('Debe existir al menos un Admin activo.', 400, 'LAST_ADMIN');
        }

        draft.users[idx] = next;
        return { state: draft, result: next };
      });

      res.json({ ok: true, user: updated });
    })
  );

  router.delete(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError('Solo Admin puede eliminar usuarios.', 403, 'FORBIDDEN_ROLE');
      }
      const { id } = req.params;
      const deleted = await store.update((draft) => {
        if (!Array.isArray(draft.users)) draft.users = [];
        const idx = draft.users.findIndex((u) => u.id === id);
        if (idx === -1) {
          throw new AppError(`Usuario no encontrado: ${id}`, 404, 'USER_NOT_FOUND');
        }
        const remainingAdmins = draft.users.filter(
          (u, i) => i !== idx && u.rol === 'Admin' && u.activo !== false
        );
        if (remainingAdmins.length === 0) {
          throw new AppError('No se puede eliminar al último Admin.', 400, 'LAST_ADMIN');
        }
        const [removed] = draft.users.splice(idx, 1);
        return { state: draft, result: removed };
      });

      res.json({ ok: true, deleted });
    })
  );

  // ---------------- FULL JSON BACKUP & RESTORE ----------------
  router.get(
    '/backup/export',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      res.json({
        ok: true,
        app: 'GymFlow OS',
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
      });
    })
  );

  router.post(
    '/backup/restore',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError('Solo Admin puede restaurar respaldos.', 403, 'FORBIDDEN_ROLE');
      }
      const payload = req.body?.data || req.body;
      if (!payload || typeof payload !== 'object' || !Array.isArray(payload.members)) {
        throw new AppError('Archivo de respaldo JSON inválido.', 400, 'INVALID_BACKUP');
      }

      const restored = await store.update((draft) => {
        const next = {
          ...draft,
          gym: payload.gym || draft.gym,
          members: Array.isArray(payload.members) ? payload.members : draft.members,
          renewals: Array.isArray(payload.renewals) ? payload.renewals : draft.renewals,
          products: Array.isArray(payload.products) ? payload.products : draft.products,
          machines: Array.isArray(payload.machines) ? payload.machines : draft.machines,
          users: Array.isArray(payload.users) && payload.users.length > 0 ? payload.users : draft.users,
        };
        if (payload.cashRegister && typeof payload.cashRegister === 'object') {
          next.cashRegister = payload.cashRegister;
        }
        next.bitacora = [
          {
            id: `BIT-${Date.now().toString().slice(-6)}`,
            timestamp: new Date().toISOString(),
            accion: 'RESPALDO_RESTAURADO',
            detalle: `Respaldo restaurado (${next.members.length} socios, ${next.machines.length} equipos)`,
          },
          ...(Array.isArray(draft.bitacora) ? draft.bitacora : []),
        ].slice(0, 100);
        return { state: next, result: { members: next.members.length, machines: next.machines.length } };
      });

      res.json({ ok: true, restored });
    })
  );

  return router;
}

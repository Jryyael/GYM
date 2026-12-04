import crypto from 'node:crypto';
import { Router } from 'express';
import { store } from '../db/store.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { DEFAULT_GYM_ID, normalizarTelefono } from '../utils/tenant.js';

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const VALID_STAFF_ROLES = new Set(['Admin', 'Encargado', 'Coach', 'Recepcionista', 'Trabajador']);

const activeStaffTokens = new Map();

function normalizeEmail(raw = '') {
  return String(raw || '').trim().toLowerCase();
}

function assertValidEmail(raw = '') {
  const email = normalizeEmail(raw);
  if (!EMAIL_RE.test(email)) {
    throw new AppError('Ingresa un correo electrónico válido (ej. nombre@gmail.com).', 400, 'INVALID_EMAIL');
  }
  return email;
}

function sanitizeStaffUser(user) {
  if (!user) return null;
  const { password, pin, resetToken, resetExpiresAt, ...safe } = user;
  return safe;
}

function resolveUserGym(data, user) {
  const targetGymId = user?.gym_id || data?.gym?.gym_id || DEFAULT_GYM_ID;
  const foundInList = Array.isArray(data?.gyms)
    ? data.gyms.find((g) => g.gym_id === targetGymId)
    : null;
  if (foundInList) return foundInList;
  if ((data?.gym?.gym_id || DEFAULT_GYM_ID) === targetGymId) return data.gym;
  return {
    gym_id: targetGymId,
    nombreGym: data?.gym?.nombreGym || 'GymFlow Centro',
  };
}

function issueStaffToken(user) {
  const token = `stf_${crypto.randomBytes(20).toString('hex')}`;
  activeStaffTokens.set(token, {
    userId: user.id,
    email: user.email || '',
    rol: user.rol || 'Admin',
    gym_id: user.gym_id || DEFAULT_GYM_ID,
    issuedAt: Date.now(),
  });
  return token;
}

export function createAuthRouter() {
  const router = Router();

  // POST /api/auth/login — Staff / Admin / Encargado / Coach / Recepcionista email + password login
  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const email = assertValidEmail(body.email || body.correo || '');
      const password = String(body.password || '').trim();
      if (!password) {
        throw new AppError('Ingresa tu contraseña.', 400, 'MISSING_PASSWORD');
      }

      const data = await store.read();
      const users = Array.isArray(data.users) ? data.users : [];
      const user = users.find((u) => normalizeEmail(u.email) === email);

      if (!user || user.activo === false) {
        throw new AppError('Correo o contraseña incorrectos.', 401, 'INVALID_CREDENTIALS');
      }

      const storedPass = String(user.password || user.pin || '').trim();
      if (!storedPass || storedPass !== password) {
        throw new AppError('Correo o contraseña incorrectos.', 401, 'INVALID_CREDENTIALS');
      }

      const gym = resolveUserGym(data, user);
      const token = issueStaffToken(user);

      res.json({
        ok: true,
        token,
        user: sanitizeStaffUser(user),
        gym,
      });
    })
  );

  // POST /api/auth/register-gym — Create a new gym tenant + Admin owner account
  router.post(
    '/register-gym',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const nombreGym = typeof body.nombreGym === 'string' ? body.nombreGym.trim() : '';
      if (nombreGym.length < 2) {
        throw new AppError('El nombre del gimnasio debe tener al menos 2 caracteres.', 400, 'MISSING_GYM_NAME');
      }
      const email = assertValidEmail(body.email || body.correo || '');
      const password = String(body.password || '').trim();
      if (password.length < 6) {
        throw new AppError('La contraseña debe tener al menos 6 caracteres.', 400, 'WEAK_PASSWORD');
      }
      const telefono = normalizarTelefono(body.telefono || body.whatsapp || '');
      if (telefono.length !== 10) {
        throw new AppError('Ingresa un teléfono válido de 10 dígitos.', 400, 'INVALID_PHONE');
      }
      const nombreAdmin =
        (typeof body.nombreAdmin === 'string' && body.nombreAdmin.trim()) ||
        `Admin ${nombreGym}`.slice(0, 60);

      const created = await store.update((draft) => {
        if (!Array.isArray(draft.users)) draft.users = [];
        if (!Array.isArray(draft.gyms)) draft.gyms = [];

        const duplicateEmail = draft.users.some((u) => normalizeEmail(u.email) === email);
        if (duplicateEmail) {
          throw new AppError('Ya existe una cuenta registrada con ese correo electrónico.', 409, 'EMAIL_EXISTS');
        }

        const slug = nombreGym
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 24);
        let gymId = `gym-${slug || 'nuevo'}-${Math.floor(10 + Math.random() * 89)}`;
        while (draft.gyms.some((g) => g.gym_id === gymId)) {
          gymId = `gym-${slug || 'nuevo'}-${Math.floor(100 + Math.random() * 899)}`;
        }

        const tenant = {
          gym_id: gymId,
          nombreGym,
          whatsappNumero: telefono,
          ownerEmail: email,
          planSaas: 'trial-7d',
          createdAt: new Date().toISOString(),
          diasApertura: {
            lunes: true,
            martes: true,
            miercoles: true,
            jueves: true,
            viernes: true,
            sabado: true,
            domingo: false,
          },
          preciosPlanes: {
            mensualidad: 750,
            semana: 260,
            visita: 90,
          },
        };
        draft.gyms.push(tenant);

        const adminUser = {
          id: `USR-${Date.now().toString().slice(-5)}`,
          gym_id: gymId,
          nombre: nombreAdmin,
          email,
          password,
          telefono,
          rol: 'Admin',
          pin: password.slice(0, 4).replace(/\D/g, '') || '1234',
          activo: true,
          permisos: {
            editarRutinasCoach: true,
            atiendeRecepcion: true,
            supervisarTurnos: true,
            eliminarHistorial: true,
          },
          createdAt: new Date().toISOString(),
        };
        draft.users.push(adminUser);

        return {
          state: draft,
          result: { user: adminUser, gym: tenant },
        };
      });

      const token = issueStaffToken(created.user);
      res.status(201).json({
        ok: true,
        token,
        user: sanitizeStaffUser(created.user),
        gym: created.gym,
      });
    })
  );

  // POST /api/auth/forgot-password — Request password recovery code/email
  router.post(
    '/forgot-password',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const email = assertValidEmail(body.email || body.correo || '');

      const outcome = await store.update((draft) => {
        const users = Array.isArray(draft.users) ? draft.users : [];
        const target = users.find((u) => normalizeEmail(u.email) === email && u.activo !== false);
        if (!target) {
          return { state: draft, result: { found: false, code: null } };
        }
        const resetCode = String(Math.floor(100000 + Math.random() * 900000));
        target.resetToken = resetCode;
        target.resetExpiresAt = Date.now() + 30 * 60 * 1000;
        return { state: draft, result: { found: true, code: resetCode, userName: target.nombre } };
      });

      res.json({
        ok: true,
        found: outcome.found,
        message:
          'Si el correo está registrado en el gimnasio, enviamos el código de recuperación para restablecer tu contraseña.',
        ...(process.env.NODE_ENV !== 'production' && outcome.found && outcome.code
          ? { devResetCode: outcome.code }
          : {}),
      });
    })
  );

  // POST /api/auth/reset-password — Complete password reset with email + recovery code
  router.post(
    '/reset-password',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const email = assertValidEmail(body.email || body.correo || '');
      const code = String(body.code || '').trim();
      const newPassword = String(body.newPassword || '').trim();
      if (!code) {
        throw new AppError('Ingresa el código de recuperación enviado a tu correo.', 400, 'MISSING_CODE');
      }
      if (newPassword.length < 6) {
        throw new AppError('La nueva contraseña debe tener al menos 6 caracteres.', 400, 'WEAK_PASSWORD');
      }

      await store.update((draft) => {
        const target = (draft.users || []).find(
          (u) => normalizeEmail(u.email) === email && u.activo !== false
        );
        if (
          !target ||
          !target.resetToken ||
          target.resetToken !== code ||
          (target.resetExpiresAt && Date.now() > target.resetExpiresAt)
        ) {
          throw new AppError('El código de recuperación es inválido o ha expirado.', 400, 'INVALID_RESET_CODE');
        }
        target.password = newPassword;
        delete target.resetToken;
        delete target.resetExpiresAt;
        return { state: draft, result: true };
      });

      res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
    })
  );

  // GET /api/auth/session — Verify staff token
  router.get(
    '/session',
    asyncHandler(async (req, res) => {
      const authHeader = String(req.headers.authorization || '');
      const token =
        String(req.headers['x-staff-token'] || '').trim() ||
        (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '');
      const session = token ? activeStaffTokens.get(token) : null;
      if (!session) {
        throw new AppError('Sesión expirada o inválida.', 401, 'INVALID_STAFF_TOKEN');
      }
      const rol = VALID_STAFF_ROLES.has(session.rol) ? session.rol : 'Admin';
      res.json({ ok: true, session: { ...session, rol } });
    })
  );

  return router;
}

import cors from 'cors';
import express from 'express';
import { store } from './db/store.js';
import { createAccessRouter } from './routes/accessRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createGymRouter } from './routes/gymRoutes.js';
import { createMembersRouter } from './routes/membersRoutes.js';
import { createPortalRouter } from './routes/portalRoutes.js';
import { createPosAndCashRouter } from './routes/posRoutes.js';
import { createRoutinesRouter } from './routes/routinesRoutes.js';
import { createSyncRouter } from './routes/syncRoutes.js';
import { defaultDigitalPersonaBridge } from './utils/digitalPersonaBridge.js';
import { errorHandler, notFoundHandler } from './utils/errors.js';
import { createRealtimeAccessService } from './utils/realtimeAccessService.js';

export function createApp(options = {}) {
  const app = express();
  const dpBridge = options.fingerprintBridge || defaultDigitalPersonaBridge;
  const realtimeAccess =
    options.realtimeAccess ||
    createRealtimeAccessService({
      store,
      dpBridge,
      serialPortClass: options.serialPortClass,
    });
  app.locals.realtimeAccess = realtimeAccess;

  const routerOptions = { ...options, realtimeAccess };

  const corsOriginRaw = process.env.CORS_ORIGIN || '*';
  const configuredOrigins =
    corsOriginRaw === '*'
      ? []
      : corsOriginRaw
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  const isOriginAllowed = (origin) => {
    if (!origin || corsOriginRaw === '*') return true;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
    if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return true;
    return configuredOrigins.some((allowed) => {
      if (allowed === '*') return true;
      if (allowed.startsWith('https://*.') || allowed.startsWith('http://*.')) {
        const suffix = allowed.replace(/^https?:\/\/\*/, '');
        return origin.endsWith(suffix);
      }
      return allowed === origin;
    });
  };

  // Chrome Private Network Access header so Vercel HTTPS reception PCs can reach http://localhost:4000
  app.use((req, res, next) => {
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Gym-Id',
        'X-User-Role',
        'X-User-Name',
        'X-User-Can-Coach',
        'X-Portal-Token',
        'X-Staff-Token',
      ],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    const roleHeader = String(req.headers['x-user-role'] || '').trim().toLowerCase();
    if (roleHeader === 'socio' || roleHeader === 'cliente') {
      const path = req.path || '';
      const allowedForMember =
        path === '/health' ||
        path === '/portal' ||
        path.startsWith('/portal/') ||
        path.startsWith('/auth/');
      if (!allowedForMember) {
        res.status(403).json({
          ok: false,
          error: {
            code: 'FORBIDDEN_MEMBER_ROLE',
            message: 'Acceso restringido: los socios solo pueden consultar el Portal de Socios.',
          },
        });
        return;
      }
    }
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      service: 'gymflow-os-server',
      monitorStatus: realtimeAccess.getStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // Modular routers
  app.use('/api/auth', createAuthRouter()); // /api/auth/*
  app.use('/api', createGymRouter(routerOptions)); // /api/gym, /api/torniquete/abrir
  app.use('/api/members', createMembersRouter(routerOptions)); // /api/members/*
  app.use('/api/access', createAccessRouter(routerOptions)); // /api/access/*
  app.use('/api', createPosAndCashRouter(routerOptions)); // /api/products/*, /api/pos/*, /api/cash-register/*
  app.use('/api', createRoutinesRouter(routerOptions)); // /api/machines/*, /api/routines/*
  app.use('/api', createSyncRouter(routerOptions)); // /api/sync/*, /api/tenants/*
  app.use('/api/portal', createPortalRouter(routerOptions)); // /api/portal/*

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

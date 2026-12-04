import 'dotenv/config';
import { createApp } from './app.js';
import { store } from './db/store.js';

const PORT = Number(process.env.PORT) || 4000;

async function start() {
  await store.ensureInitialized();
  const app = createApp();

  app.listen(PORT, () => {
    console.log(`GymFlow OS API escuchando en http://localhost:${PORT}`);
    if (process.env.DISABLE_AUTO_MONITOR !== '1') {
      app.locals.realtimeAccess?.startContinuousMonitor().catch((err) => {
        console.warn('[Monitor DigitalPersona] No se pudo iniciar al arrancar:', err?.message);
      });
    }
  });

  const shutdown = async () => {
    await app.locals.realtimeAccess?.stopContinuousMonitor({ disable: true }).catch(() => {});
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Error al arrancar GymFlow OS Server:', err);
  process.exit(1);
});

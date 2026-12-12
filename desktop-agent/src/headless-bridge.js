'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { JsoBridgeEngine } = require('./bridgeEngine');

const logDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'JSO-Hardware-Bridge');
fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, 'bridge.log');

function appendLog(line) {
  const stamped = `[${new Date().toISOString()}] ${line}\n`;
  try {
    fs.appendFileSync(logFile, stamped, 'utf8');
  } catch {}
  try {
    process.stdout.write(stamped);
  } catch {}
}

async function run() {
  const engine = new JsoBridgeEngine({
    port: Number(process.env.PORT) || 5000,
    configDir: path.join(process.env.APPDATA || os.tmpdir(), 'jso-hardware-agent'),
    resourcesPath: path.resolve(__dirname, '..'),
    appRoot: path.resolve(__dirname, '..'),
  });

  engine.on('state-changed', (st) => {
    const lectorOn = Boolean(st?.hardware?.lector?.connected);
    const tplCount = Number(st?.enrolledTemplatesCount) || 0;
    appendLog(`STATUS lector=${lectorOn ? 'CONECTADO' : 'EN_ESPERA'} plantillas=${tplCount} com=${st?.hardware?.torniquete?.port || 'AUTO'}`);
  });

  engine.on('scan', (evt) => {
    if (!evt) return;
    appendLog(`SCAN mode=${evt.mode || 'verify'} type=${evt.type || ''} ok=${evt.ok} progress=${evt.progress || 0}`);
  });

  process.on('uncaughtException', (err) => {
    appendLog(`UNCAUGHT: ${err && err.message ? err.message : String(err)}`);
  });
  process.on('unhandledRejection', (reason) => {
    appendLog(`UNHANDLED: ${reason && reason.message ? reason.message : String(reason)}`);
  });

  const status = await engine.start();
  appendLog(
    `INICIADO http://127.0.0.1:${engine.port} supabase=${engine.supabaseConfig.url} plantillas=${status?.enrolledTemplatesCount || 0} lector=${Boolean(status?.hardware?.lector?.connected)}`
  );
}

run().catch((err) => {
  appendLog(`FATAL: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});

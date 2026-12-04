import { SerialPort } from 'serialport';

const DEFAULT_PULSE_MS = 600;
const activeTurnstileHandles = new Set();
const portQueues = new Map();

function delayMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function closePortAsync(port) {
  return new Promise((resolve) => {
    try {
      if (port && port.isOpen) {
        port.close(() => resolve());
      } else {
        resolve();
      }
    } catch {
      resolve();
    }
  });
}

export async function listRealSerialPorts(SerialPortImpl = SerialPort) {
  const rawPorts = await SerialPortImpl.list();
  return (Array.isArray(rawPorts) ? rawPorts : []).map((p) => {
    const portPath = p.path || '';
    const extra = p.friendlyName || (p.manufacturer ? `${portPath} (${p.manufacturer})` : portPath);
    return {
      port: portPath,
      path: portPath,
      manufacturer: p.manufacturer || '',
      serialNumber: p.serialNumber || '',
      pnpId: p.pnpId || '',
      vendorId: p.vendorId || '',
      productId: p.productId || '',
      friendlyName: p.friendlyName || '',
      hardwareDetected: true,
      label: extra,
    };
  });
}

function openPortAsync(port) {
  return new Promise((resolve, reject) => {
    port.open((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function setPortSignalsAsync(port, signals) {
  return new Promise((resolve, reject) => {
    if (typeof port.set !== 'function') {
      resolve();
      return;
    }
    port.set(signals, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function writeAndDrainAsync(port, chunk) {
  return new Promise((resolve, reject) => {
    port.write(chunk, (writeErr) => {
      if (writeErr) {
        reject(writeErr);
        return;
      }
      if (typeof port.drain === 'function') {
        port.drain((drainErr) => {
          if (drainErr) reject(drainErr);
          else resolve();
        });
      } else {
        resolve();
      }
    });
  });
}

function closePortSafe(port) {
  try {
    if (port && port.isOpen) {
      port.close(() => {});
    }
  } catch {
    // Ignore errors during cleanup close
  }
}

export async function releaseAllTurnstileHandles() {
  for (const port of [...activeTurnstileHandles]) {
    try {
      await setPortSignalsAsync(port, { dtr: false, rts: false });
    } catch {
      // Ignore cleanup pin error
    }
    await closePortAsync(port);
    activeTurnstileHandles.delete(port);
  }
  portQueues.clear();
}

/**
 * Opens the physical COM port via `serialport`, sends a short ZKTeco TS1000 Plus trigger pulse
 * (`"1\n"` + `"OPEN\n"` + DTR/RTS true for `pulseMs`, default 600ms within 500-800ms), then
 * immediately releases DTR/RTS and closes the port so the turnstile locks after one pass and
 * the next member can check in immediately without any 5s wait.
 */
export async function openPhysicalTurnstile({
  puerto = 'AUTO',
  baudRate = 9600,
  pulseMs = DEFAULT_PULSE_MS,
  SerialPortImpl = SerialPort,
}) {
  let targetPort = typeof puerto === 'string' && puerto.trim() ? puerto.trim() : 'AUTO';
  const cleanBaud = Math.max(300, Math.round(Number(baudRate) || 9600));
  const cleanPulseMs = Math.min(
    800,
    Math.max(500, Math.round(Number(pulseMs) || DEFAULT_PULSE_MS))
  );

  if (/^AUTO$/i.test(targetPort)) {
    const detected = await listRealSerialPorts(SerialPortImpl);
    if (detected.length === 0) {
      const err = new Error(
        'No se detectó ningún puerto COM físico conectado para abrir el torniquete (SerialPort.list() vacío).'
      );
      err.code = 'SERIAL_PORT_NOT_FOUND';
      throw err;
    }
    const preferredCom18 = detected.find((d) => /^COM18$/i.test(d.path));
    targetPort = preferredCom18 ? preferredCom18.path : detected[0].path;
  }

  // Queue per COM port only for the active ~600ms pulse duration so rapid back-to-back scans never hit Access denied
  const prevTask = portQueues.get(targetPort) || Promise.resolve();
  const runPulse = async () => {
    const port = new SerialPortImpl({
      path: targetPort,
      baudRate: cleanBaud,
      autoOpen: false,
    });

    await openPortAsync(port);
    activeTurnstileHandles.add(port);

    try {
      await setPortSignalsAsync(port, { dtr: true, rts: true });
      await writeAndDrainAsync(port, '1\n');
      await writeAndDrainAsync(port, 'OPEN\n');
      await delayMs(cleanPulseMs);
      await setPortSignalsAsync(port, { dtr: false, rts: false });
    } finally {
      await closePortAsync(port);
      activeTurnstileHandles.delete(port);
    }

    return {
      ok: true,
      puerto: targetPort,
      baudRate: cleanBaud,
      pulseMs: cleanPulseMs,
      pulsoEnviado: true,
      modoReal: true,
      señales: ['1\\n', 'OPEN\\n', 'DTR=true->false', 'RTS=true->false', `pulse=${cleanPulseMs}ms`],
    };
  };

  const nextTask = prevTask.catch(() => {}).then(runPulse);
  portQueues.set(targetPort, nextTask);
  try {
    return await nextTask;
  } finally {
    if (portQueues.get(targetPort) === nextTask) {
      portQueues.delete(targetPort);
    }
  }
}

/**
 * Shared helper that records a real OS serial failure on `gym.turnstileUsb` & `bitacora`.
 */
export async function recordTurnstileHardwareError(
  store,
  { puerto, baudRate, ventanaSegundos, osMsg }
) {
  const nowIso = new Date().toISOString();
  await store.update((draft) => {
    draft.gym.turnstileUsb = {
      ...(draft.gym.turnstileUsb || {}),
      puerto,
      baudRate,
      ventanaSegundos,
      conectado: false,
      estado: 'sin_respuesta',
      modoSimulacion: false,
      ultimaPruebaAt: nowIso,
      mensaje: osMsg,
    };
    draft.bitacora.unshift({
      id: `BIT-${Date.now().toString().slice(-6)}`,
      timestamp: nowIso,
      accion: 'TORNIQUETE_USB_ERROR',
      detalle: `${puerto} (${baudRate} baud) — ${osMsg}`,
    });
    draft.bitacora = draft.bitacora.slice(0, 100);
    return { state: draft, result: null };
  });
}

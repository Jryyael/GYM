import { exec } from 'node:child_process';
import fs from 'node:fs/promises';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

export const BASE_USB_PORTS = [
  'AUTO',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'COM10',
];

export async function detectHostSerialPorts() {
  const detectedHardware = [];
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execAsync(
        'reg query HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM',
        { timeout: 800 }
      );
      const matches = String(stdout || '').match(/\bCOM\d+\b/gi) || [];
      matches.forEach((p) => {
        const clean = p.toUpperCase();
        if (!detectedHardware.includes(clean)) detectedHardware.push(clean);
      });
    } else {
      const entries = await fs.readdir('/dev');
      entries
        .filter((f) => /^tty(USB|ACM)\d+$/i.test(f))
        .forEach((f) => detectedHardware.push(`/dev/${f}`));
    }
  } catch {
    // Ignore when OS serial registry or /dev is unavailable
  }

  const allPorts = [...BASE_USB_PORTS];
  detectedHardware.forEach((p) => {
    if (!allPorts.includes(p)) allPorts.push(p);
  });

  return {
    detectedHardware,
    ports: allPorts.map((p) => ({
      port: p,
      hardwareDetected: p === 'AUTO' ? detectedHardware.length > 0 : detectedHardware.includes(p),
      label:
        p === 'AUTO'
          ? 'AUTO (Detección automática USB)'
          : detectedHardware.includes(p)
          ? `${p} (Detectado en equipo)`
          : p,
    })),
  };
}

export function evaluateUsbPortStatus(cleanPort, detectedHardware = [], simularFallo = false) {
  const isOfflineMock =
    Boolean(simularFallo) ||
    /^(DESCONECTADO|NINGUNO|OFFLINE|SIN_CONEXION|NONE|COM99)$/i.test(cleanPort);

  const isKnownValidFormat =
    /^AUTO$/i.test(cleanPort) ||
    /^COM([1-9]|[1-8]\d|9[0-8])$/i.test(cleanPort) ||
    /^\/dev\/tty(USB|ACM|S)\d+$/i.test(cleanPort) ||
    detectedHardware.includes(cleanPort);

  const conectado = !isOfflineMock && isKnownValidFormat;
  const fisicoDetectado = detectedHardware.includes(cleanPort);
  const isAuto = /^AUTO$/i.test(cleanPort);

  return {
    conectado,
    fisicoDetectado,
    modoSimulacion: false,
  };
}

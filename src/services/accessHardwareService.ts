import { backendSync, subscribeAccessStream } from './apiClient';
import {
  loadHardwareConfig,
  playHardwareTone,
  saveHardwareConfig,
  type AccessHardwareConfig,
} from './hardwareConfigStore';

export type AccessHardwareProtocol =
  | 'usb_serial_relay'
  | 'bridge_sdk'
  | 'ip_webhook'
  | 'simulator';

export interface AccessHardwareStatusResult {
  ok: boolean;
  connected: boolean;
  protocol: AccessHardwareProtocol;
  message: string;
}

export interface AccessPulseResult {
  ok: boolean;
  protocol: AccessHardwareProtocol;
  pulseMs: number;
  message: string;
}

export interface AccessEnrollResult {
  ok: boolean;
  memberId: string;
  huellaId?: string;
  huellaTemplate?: string;
  huellaFpHash?: string;
  message: string;
}

export interface AccessScanEvent {
  source: AccessHardwareProtocol;
  token?: string;
  huellaId?: string;
  memberId?: string;
  allowed?: boolean;
  raw?: unknown;
}

export interface AccessHardwareAdapter {
  readonly protocol: AccessHardwareProtocol;
  readonly label: string;
  connectDevice(): Promise<AccessHardwareStatusResult>;
  testPulseOpen(durationMs?: number, reason?: string): Promise<AccessPulseResult>;
  enrollFingerprint(memberId: string, options?: { puertoUsb?: string }): Promise<AccessEnrollResult>;
  onAccessScan(callback: (event: AccessScanEvent) => void): () => void;
  disconnectDevice?(): Promise<void>;
}

/** Verifica si Web Serial API está disponible en este navegador de forma segura. */
export function isWebSerialSupported(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof (navigator as Navigator & { serial?: unknown }).serial !== 'undefined';
  } catch {
    return false;
  }
}

/** Lista los puertos USB/Serial ya autorizados mediante navigator.serial.getPorts(). */
export async function listAuthorizedSerialPorts(): Promise<{
  supported: boolean;
  portsCount: number;
  labels: string[];
}> {
  if (!isWebSerialSupported()) {
    return { supported: false, portsCount: 0, labels: [] };
  }
  try {
    const serialApi = (navigator as Navigator & { serial: Serial }).serial;
    const ports = (await serialApi.getPorts?.()) || [];
    const labels = ports.map((p, idx) => {
      const info = typeof p.getInfo === 'function' ? p.getInfo() : {};
      if (info?.usbVendorId) {
        return `USB-${String(info.usbVendorId).toString()}`;
      }
      return `Serial #${idx + 1}`;
    });
    return { supported: true, portsCount: ports.length, labels };
  } catch {
    return { supported: true, portsCount: 0, labels: [] };
  }
}

/** Solicita selección de puerto USB/Serial real mediante navigator.serial.requestPort() y devuelve lista actualizada. */
export async function requestAndDetectSerialPort(): Promise<{
  supported: boolean;
  ok: boolean;
  portsCount: number;
  labels: string[];
  message: string;
}> {
  if (!isWebSerialSupported()) {
    return {
      supported: false,
      ok: false,
      portsCount: 0,
      labels: [],
      message: 'Web Serial no soportado en este navegador. Se usará puente COM local.',
    };
  }
  try {
    const serialApi = (navigator as Navigator & { serial: Serial }).serial;
    await serialApi.requestPort?.();
    const list = await listAuthorizedSerialPorts();
    return {
      supported: true,
      ok: list.portsCount > 0,
      portsCount: list.portsCount,
      labels: list.labels,
      message:
        list.portsCount > 0
          ? `${list.portsCount} puerto(s) USB/Serial autorizado(s)`
          : 'Sin puertos USB seleccionados.',
    };
  } catch (err) {
    const list = await listAuthorizedSerialPorts();
    return {
      supported: true,
      ok: list.portsCount > 0,
      portsCount: list.portsCount,
      labels: list.labels,
      message: err instanceof Error ? err.message : 'Selección de puerto cancelada.',
    };
  }
}

/** Se suscribe en tiempo real a eventos connect/disconnect de navigator.serial. */
export function subscribeSerialPortEvents({
  onConnect,
  onDisconnect,
}: {
  onConnect?: () => void;
  onDisconnect?: () => void;
}): () => void {
  if (!isWebSerialSupported()) return () => {};
  try {
    const serialApi = (navigator as Navigator & { serial: Serial }).serial;
    const handleConnect = () => onConnect?.();
    const handleDisconnect = () => onDisconnect?.();
    serialApi.addEventListener?.('connect', handleConnect);
    serialApi.addEventListener?.('disconnect', handleDisconnect);
    return () => {
      try {
        serialApi.removeEventListener?.('connect', handleConnect);
        serialApi.removeEventListener?.('disconnect', handleDisconnect);
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

let activeSerialPort: SerialPort | null = null;

/** Adaptador USB Serial / Relevador COM (Web Serial + puente local COM). */
export class UsbSerialRelayAdapter implements AccessHardwareAdapter {
  readonly protocol: AccessHardwareProtocol = 'usb_serial_relay';
  readonly label = 'USB Serial / Relevador';
  private config: AccessHardwareConfig;

  constructor(config: AccessHardwareConfig) {
    this.config = config;
  }

  async connectDevice(): Promise<AccessHardwareStatusResult> {
    try {
      if (isWebSerialSupported()) {
        const serialApi = (navigator as Navigator & { serial: Serial }).serial;
        const port = await serialApi.requestPort();
        if (!port.readable && !port.writable) {
          await port.open({ baudRate: Number(this.config.baudRate) || 9600 });
        }
        activeSerialPort = port;
        return {
          ok: true,
          connected: true,
          protocol: this.protocol,
          message: `Puerto USB Serial abierto a ${this.config.baudRate || 9600} baudios.`,
        };
      }

      const res = await backendSync.testTurnstileUsb({
        puerto: this.config.portOrEndpoint || 'AUTO',
        baudRate: Number(this.config.baudRate) || 9600,
      });
      return {
        ok: Boolean(res?.ok),
        connected: Boolean(res?.ok),
        protocol: this.protocol,
        message: res?.message || 'Probado vía puente USB local.',
      };
    } catch (err) {
      return {
        ok: false,
        connected: false,
        protocol: this.protocol,
        message: err instanceof Error ? err.message : 'No se pudo abrir el relevador USB Serial.',
      };
    }
  }

  async testPulseOpen(durationMs = 600, reason = 'Apertura torniquete'): Promise<AccessPulseResult> {
    const cleanMs = Math.min(5000, Math.max(200, Math.round(durationMs)));
    const customCmd = String(this.config.serialCommand || 'OPEN').trim() || 'OPEN';
    try {
      if (activeSerialPort?.writable) {
        const writer = activeSerialPort.writable.getWriter();
        try {
          // Envía comando serial personalizable (OPEN, 1, pulso relé) + bytes CH340/LCUS si aplica
          if (customCmd === 'RELAY_HEX') {
            await writer.write(new Uint8Array([0xa0, 0x01, 0x01, 0xa2]));
          } else {
            const encoder = new TextEncoder();
            await writer.write(encoder.encode(`${customCmd}\n`));
          }
        } finally {
          writer.releaseLock();
        }
        return {
          ok: true,
          protocol: this.protocol,
          pulseMs: cleanMs,
          message: `Comando "${customCmd}" enviado por Web Serial (${cleanMs}ms · ${this.config.baudRate || 9600} baud).`,
        };
      }

      const webhookUrl = String(this.config.ipWebhookUrl || 'http://localhost:5000/open-turnstile').trim();
      const seconds = Math.max(1, Math.round(this.config.openSeconds || 5));
      if (webhookUrl && /^https?:\/\/localhost/i.test(webhookUrl)) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 1800);
          const localRes = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              port: this.config.portOrEndpoint || 'COM5',
              baudRate: Number(this.config.baudRate) || 9600,
              command: customCmd,
              pulseMs: cleanMs,
              reason,
            }),
            signal: ctrl.signal,
          });
          clearTimeout(t);
          if (localRes.ok) {
            return {
              ok: true,
              protocol: this.protocol,
              pulseMs: cleanMs,
              message: `Comando "${customCmd}" enviado a ${this.config.portOrEndpoint || 'COM5'} (${this.config.baudRate || 9600} baud).`,
            };
          }
        } catch {
          // Fallback al backendSync
        }
      }

      const res = await backendSync.openTurnstile(
        'hardware_adapter',
        reason,
        seconds,
        this.config.portOrEndpoint || 'AUTO'
      );
      return {
        ok: Boolean(res?.ok !== false),
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: res?.message || `Pulso "${customCmd}" enviado a ${this.config.portOrEndpoint || 'AUTO'}.`,
      };
    } catch (err) {
      return {
        ok: false,
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: err instanceof Error ? err.message : 'Error enviando pulso al torniquete USB.',
      };
    }
  }

  async enrollFingerprint(memberId: string): Promise<AccessEnrollResult> {
    try {
      const cap = await backendSync.captureFingerprintStream({ forceReal: true });
      if (!cap?.ok) {
        return { ok: false, memberId, message: cap?.error || 'No se detectó huella.' };
      }
      return {
        ok: true,
        memberId,
        huellaId: cap.huellaId,
        huellaTemplate: cap.huellaTemplate,
        huellaFpHash: cap.huellaFpHash,
        message: 'Huella capturada vía puente local.',
      };
    } catch (err) {
      return {
        ok: false,
        memberId,
        message: err instanceof Error ? err.message : 'Error capturando huella.',
      };
    }
  }

  onAccessScan(callback: (event: AccessScanEvent) => void): () => void {
    return subscribeAccessStream({
      onAccess: (data: unknown) => callback({ source: this.protocol, raw: data }),
    });
  }

  async disconnectDevice(): Promise<void> {
    try {
      if (activeSerialPort) {
        await activeSerialPort.close();
        activeSerialPort = null;
      }
    } catch {
      activeSerialPort = null;
    }
  }
}

/** Adaptador Puente Local SDK (DigitalPersona U.are.U 4500 / ZKTeco BioSDK localhost). */
export class BridgeSdkAdapter implements AccessHardwareAdapter {
  readonly protocol: AccessHardwareProtocol = 'bridge_sdk';
  readonly label = 'Puente Local SDK (DigitalPersona / ZKTeco)';
  private config: AccessHardwareConfig;

  constructor(config: AccessHardwareConfig) {
    this.config = config;
  }

  async connectDevice(): Promise<AccessHardwareStatusResult> {
    try {
      const readerRes = await backendSync.testUsbReader({
        puerto: this.config.portOrEndpoint || 'DigitalPersona U.are.U 4500',
      });
      return {
        ok: Boolean(readerRes?.ok),
        connected: Boolean(readerRes?.ok),
        protocol: this.protocol,
        message: readerRes?.message || 'Puente SDK verificado.',
      };
    } catch (err) {
      return {
        ok: false,
        connected: false,
        protocol: this.protocol,
        message: err instanceof Error ? err.message : 'No se detectó el puente local SDK.',
      };
    }
  }

  async testPulseOpen(durationMs = 600, reason = 'Acceso socio verificado'): Promise<AccessPulseResult> {
    const cleanMs = Math.min(5000, Math.max(200, Math.round(durationMs)));
    try {
      const res = await backendSync.openTurnstile(
        'bridge_sdk',
        reason,
        Math.max(1, Number(this.config.openSeconds) || 5),
        this.config.portOrEndpoint || 'AUTO'
      );
      return {
        ok: Boolean(res?.ok !== false),
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: res?.message || `Pulso SDK enviado (${cleanMs}ms).`,
      };
    } catch (err) {
      return {
        ok: false,
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: err instanceof Error ? err.message : 'Error comunicando con puente local.',
      };
    }
  }

  async enrollFingerprint(memberId: string, options?: { puertoUsb?: string }): Promise<AccessEnrollResult> {
    try {
      const cap = await backendSync.captureFingerprintStream({ forceReal: true });
      if (!cap?.ok) {
        return { ok: false, memberId, message: cap?.error || 'Lector biométrico no disponible.' };
      }
      const saved = await backendSync.registerFingerprint(memberId, {
        huellaId: cap.huellaId,
        huellaTemplate: cap.huellaTemplate,
        huellaFpHash: cap.huellaFpHash,
        puertoUsb: options?.puertoUsb || this.config.portOrEndpoint || 'DigitalPersona U.are.U 4500',
      });
      return {
        ok: Boolean(saved?.ok !== false),
        memberId,
        huellaId: cap.huellaId,
        huellaTemplate: cap.huellaTemplate,
        huellaFpHash: cap.huellaFpHash,
        message: 'Huella enrolada mediante SDK local.',
      };
    } catch (err) {
      return {
        ok: false,
        memberId,
        message: err instanceof Error ? err.message : 'No se pudo enrolar la huella.',
      };
    }
  }

  onAccessScan(callback: (event: AccessScanEvent) => void): () => void {
    return subscribeAccessStream({
      onAccess: (data: unknown) => callback({ source: this.protocol, raw: data }),
    });
  }
}

/** Adaptador Controlador de Red / IP Webhook (ZKTeco InBio / Hikvision / ESP32 HTTP). */
export class IpWebhookControllerAdapter implements AccessHardwareAdapter {
  readonly protocol: AccessHardwareProtocol = 'ip_webhook';
  readonly label = 'Controlador Red / IP (Webhook)';
  private config: AccessHardwareConfig;

  constructor(config: AccessHardwareConfig) {
    this.config = config;
  }

  async connectDevice(): Promise<AccessHardwareStatusResult> {
    const endpoint = String(this.config.ipWebhookUrl || this.config.portOrEndpoint || '').trim();
    if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
      return {
        ok: false,
        connected: false,
        protocol: this.protocol,
        message: 'Ingresa una URL HTTP(S) válida del controlador IP (ej. http://192.168.1.201/open).',
      };
    }
    return {
      ok: true,
      connected: true,
      protocol: this.protocol,
      message: `Endpoint IP configurado: ${endpoint}`,
    };
  }

  async testPulseOpen(durationMs = 600, reason = 'Apertura IP'): Promise<AccessPulseResult> {
    const endpoint = String(this.config.ipWebhookUrl || this.config.portOrEndpoint || '').trim();
    const cleanMs = Math.min(5000, Math.max(200, Math.round(durationMs)));
    if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
      return {
        ok: false,
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: 'URL de controlador IP no configurada.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'OPEN_TURNSTILE', pulseMs: cleanMs, reason }),
        signal: controller.signal,
      });
      return {
        ok: response.ok,
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: response.ok
          ? `Señal HTTP ${response.status} enviada al controlador IP.`
          : `Controlador respondió HTTP ${response.status}.`,
      };
    } catch (err) {
      return {
        ok: false,
        protocol: this.protocol,
        pulseMs: cleanMs,
        message: err instanceof Error ? err.message : 'Sin respuesta del controlador IP.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async enrollFingerprint(memberId: string): Promise<AccessEnrollResult> {
    return {
      ok: false,
      memberId,
      message: 'El enrolamiento remoto se gestiona desde la consola del controlador IP o SDK USB.',
    };
  }

  onAccessScan(callback: (event: AccessScanEvent) => void): () => void {
    return subscribeAccessStream({
      onAccess: (data: unknown) => callback({ source: this.protocol, raw: data }),
    });
  }
}

/** Adaptador Simulador Seguro (ideal para pruebas y demostraciones sin hardware conectado). */
export class SimulatorAccessAdapter implements AccessHardwareAdapter {
  readonly protocol: AccessHardwareProtocol = 'simulator';
  readonly label = 'Modo Simulador';

  async connectDevice(): Promise<AccessHardwareStatusResult> {
    return {
      ok: true,
      connected: true,
      protocol: this.protocol,
      message: 'Simulador de torniquete y biométrico activo.',
    };
  }

  async testPulseOpen(durationMs = 600): Promise<AccessPulseResult> {
    return {
      ok: true,
      protocol: this.protocol,
      pulseMs: durationMs,
      message: `Pulso simulado (${durationMs}ms) completado.`,
    };
  }

  async enrollFingerprint(memberId: string): Promise<AccessEnrollResult> {
    const suffix = String(Date.now()).slice(-4);
    return {
      ok: true,
      memberId,
      huellaId: `FP-SIM-${suffix}`,
      message: `Huella simulada FP-SIM-${suffix} lista.`,
    };
  }

  onAccessScan(): () => void {
    return () => {};
  }
}

/** Crea la instancia del adaptador universal según el protocolo seleccionado. */
export function createAccessHardwareAdapter(
  override?: Partial<AccessHardwareConfig>
): AccessHardwareAdapter {
  const cfg = {
    ...loadHardwareConfig().accessHardware,
    ...(override || {}),
  };
  switch (cfg.protocol) {
    case 'usb_serial_relay':
      return new UsbSerialRelayAdapter(cfg);
    case 'ip_webhook':
      return new IpWebhookControllerAdapter(cfg);
    case 'simulator':
      return new SimulatorAccessAdapter();
    case 'bridge_sdk':
    default:
      return new BridgeSdkAdapter(cfg);
  }
}

/** Conecta y guarda estado del adaptador seleccionado. */
export async function connectAccessHardware(
  override?: Partial<AccessHardwareConfig>
): Promise<AccessHardwareStatusResult> {
  const adapter = createAccessHardwareAdapter(override);
  const res = await adapter.connectDevice();
  saveHardwareConfig({
    accessHardware: {
      ...loadHardwareConfig().accessHardware,
      ...(override || {}),
      connected: res.connected,
    },
  });
  return res;
}

/** Dispara el pulso de apertura del torniquete con tono de confirmación seguro. */
export async function triggerTurnstileOpen(
  reason = 'Acceso autorizado',
  override?: Partial<AccessHardwareConfig>
): Promise<AccessPulseResult> {
  const cfg = {
    ...loadHardwareConfig().accessHardware,
    ...(override || {}),
  };
  playHardwareTone('access_ok');
  const adapter = createAccessHardwareAdapter(cfg);
  return adapter.testPulseOpen(cfg.pulseMs || 600, reason);
}

/** Emite alerta sonora de acceso denegado sin enviar señal de apertura. */
export function notifyAccessDeniedTone(): void {
  playHardwareTone('access_denied');
}

/** Suscribe eventos de lectura física al adaptador activo. */
export function subscribeAccessHardwareEvents(
  callback: (event: AccessScanEvent) => void,
  override?: Partial<AccessHardwareConfig>
): () => void {
  const adapter = createAccessHardwareAdapter(override);
  return adapter.onAccessScan(callback);
}

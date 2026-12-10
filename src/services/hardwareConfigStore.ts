import { DEFAULT_HARDWARE_CONFIG } from '../data/mockData';

export const HARDWARE_CONFIG_STORAGE_KEY = 'gymflow_hardware_config_v1';

export interface BarcodeHardwareConfig {
  mode?: 'usb' | 'bluetooth';
  connected?: boolean;
  deviceLabel?: string;
  autoOpenPosOnScan: boolean;
  checkinOnMemberScan?: boolean;
  playBeepOnScan: boolean;
  minLength: number;
  maxIntervalMs: number;
}

export interface PrinterHardwareConfig {
  mode: 'bluetooth_escpos' | 'system_usb';
  paperWidth: '58mm' | '80mm';
  autoPrintOnCheckout?: boolean;
  bluetoothDeviceName: string;
  bluetoothConnected: boolean;
  usbConnected?: boolean;
  usbDeviceLabel?: string;
}

export interface AccessHardwareConfig {
  protocol: 'usb_serial_relay' | 'bridge_sdk' | 'ip_webhook' | 'simulator';
  modelLabel: string;
  portOrEndpoint: string;
  baudRate: number;
  serialCommand?: string;
  ipWebhookUrl: string;
  pulseMs: number;
  openSeconds: number;
  connected: boolean;
}

export interface FingerprintHardwareConfig {
  readerBrand?: string;
  bridgePorts?: number[];
  reconnectIntervalMs?: number;
}

export type GymHardwareProfileId = 'base_black_horse' | 'base_plus_facial' | 'facial_extra';

export interface FacialModuleConfig {
  enabled: boolean;
  terminalEndpoint?: string;
  modelLabel?: string;
}

export interface HardwareConfig {
  hardwareProfile?: GymHardwareProfileId;
  facialModule?: FacialModuleConfig;
  barcode: BarcodeHardwareConfig;
  printer: PrinterHardwareConfig;
  accessHardware: AccessHardwareConfig;
  fingerprint?: FingerprintHardwareConfig;
}

/** Combina la configuración de hardware con valores por defecto seguros. */
export function mergeHardwareConfig(raw?: Partial<HardwareConfig> | null): HardwareConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validProfile =
    src.hardwareProfile === 'base_plus_facial' || src.hardwareProfile === 'facial_extra'
      ? src.hardwareProfile
      : 'base_black_horse';
  return {
    hardwareProfile: validProfile,
    facialModule: {
      enabled: validProfile !== 'base_black_horse' || Boolean(src.facialModule?.enabled),
      terminalEndpoint: String(src.facialModule?.terminalEndpoint || '').trim(),
      modelLabel: String(src.facialModule?.modelLabel || 'Terminal / Cámara Facial IP').trim(),
    },
    barcode: {
      ...DEFAULT_HARDWARE_CONFIG.barcode,
      ...(src.barcode || {}),
    } as BarcodeHardwareConfig,
    printer: {
      ...DEFAULT_HARDWARE_CONFIG.printer,
      ...(src.printer || {}),
      paperWidth: src.printer?.paperWidth === '80mm' ? '80mm' : '58mm',
      mode: src.printer?.mode === 'bluetooth_escpos' ? 'bluetooth_escpos' : 'system_usb',
    } as PrinterHardwareConfig,
    accessHardware: {
      ...DEFAULT_HARDWARE_CONFIG.accessHardware,
      ...(src.accessHardware || {}),
      serialCommand: src.accessHardware?.serialCommand ?? DEFAULT_HARDWARE_CONFIG.accessHardware.serialCommand ?? 'OPEN',
    } as AccessHardwareConfig,
    fingerprint: {
      ...DEFAULT_HARDWARE_CONFIG.fingerprint,
      ...(src.fingerprint || {}),
    } as FingerprintHardwareConfig,
  };
}

const runtimeHardwareStatus = {
  barcodeConnected: false,
  barcodeDeviceLabel: '',
  printerUsbConnected: false,
  printerUsbDeviceLabel: '',
};

/** Lee de forma segura la configuración de hardware desde localStorage. */
export function loadHardwareConfig(fallbackConfig?: Partial<HardwareConfig> | null): HardwareConfig {
  const base = mergeHardwareConfig(fallbackConfig);
  try {
    const applyRuntime = (cfg: HardwareConfig): HardwareConfig => ({
      ...cfg,
      barcode: {
        ...cfg.barcode,
        connected: runtimeHardwareStatus.barcodeConnected,
        deviceLabel: runtimeHardwareStatus.barcodeDeviceLabel || cfg.barcode.deviceLabel || '',
      },
      printer: {
        ...cfg.printer,
        bluetoothConnected: false,
        usbConnected: runtimeHardwareStatus.printerUsbConnected,
        usbDeviceLabel: runtimeHardwareStatus.printerUsbDeviceLabel || cfg.printer.usbDeviceLabel || '',
      },
    });

    if (typeof window === 'undefined' || !window.localStorage) return applyRuntime(base);
    const raw = window.localStorage.getItem(HARDWARE_CONFIG_STORAGE_KEY);
    if (!raw) return applyRuntime(base);
    const parsed = JSON.parse(raw);
    return applyRuntime(
      mergeHardwareConfig({
        hardwareProfile: parsed?.hardwareProfile ?? base.hardwareProfile,
        facialModule: { ...base.facialModule, ...(parsed?.facialModule || {}) },
        barcode: { ...base.barcode, ...(parsed?.barcode || {}) },
        printer: { ...base.printer, ...(parsed?.printer || {}) },
        accessHardware: { ...base.accessHardware, ...(parsed?.accessHardware || {}) },
      })
    );
  } catch {
    return base;
  }
}

/** Guarda de forma segura la configuración de hardware en localStorage. */
export function saveHardwareConfig(next: Partial<HardwareConfig>): HardwareConfig {
  if (next.barcode && 'connected' in next.barcode) {
    runtimeHardwareStatus.barcodeConnected = Boolean(next.barcode.connected);
    if (next.barcode.deviceLabel !== undefined) {
      runtimeHardwareStatus.barcodeDeviceLabel = next.barcode.deviceLabel || '';
    }
  }
  if (next.printer && 'usbConnected' in next.printer) {
    runtimeHardwareStatus.printerUsbConnected = Boolean(next.printer.usbConnected);
    if (next.printer.usbDeviceLabel !== undefined) {
      runtimeHardwareStatus.printerUsbDeviceLabel = next.printer.usbDeviceLabel || '';
    }
  }

  const current = loadHardwareConfig();
  const merged = mergeHardwareConfig({
    hardwareProfile: next.hardwareProfile ?? current.hardwareProfile,
    facialModule: { ...(current.facialModule || {}), ...(next.facialModule || {}) },
    barcode: { ...current.barcode, ...(next.barcode || {}) },
    printer: { ...current.printer, ...(next.printer || {}) },
    accessHardware: { ...current.accessHardware, ...(next.accessHardware || {}) },
  });
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const persisted = {
        ...merged,
        barcode: { ...merged.barcode, connected: false },
        printer: { ...merged.printer, bluetoothConnected: false, usbConnected: false },
        accessHardware: { ...merged.accessHardware, connected: false },
      };
      window.localStorage.setItem(HARDWARE_CONFIG_STORAGE_KEY, JSON.stringify(persisted));
      window.dispatchEvent(new CustomEvent('gymflow:hardware-status-changed', { detail: merged }));
    }
  } catch {
    // Ignore storage quota or SSR restrictions
  }
  return merged;
}

/** Reproduce un tono corto Web Audio sin fallar en navegadores o entornos sin AudioContext. */
export function playHardwareTone(kind: 'scan_ok' | 'scan_unknown' | 'access_ok' | 'access_denied' = 'scan_ok'): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleBeep = (freq: number, startOffset: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(gainVal, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + durationSec);
    };

    if (kind === 'scan_ok') {
      scheduleBeep(1760, 0, 0.08, 'sine', 0.14);
    } else if (kind === 'scan_unknown') {
      scheduleBeep(440, 0, 0.09, 'triangle', 0.14);
      scheduleBeep(330, 0.11, 0.12, 'triangle', 0.14);
    } else if (kind === 'access_ok') {
      scheduleBeep(1046, 0, 0.09, 'sine', 0.14);
      scheduleBeep(1397, 0.1, 0.14, 'sine', 0.15);
    } else {
      scheduleBeep(240, 0, 0.14, 'sawtooth', 0.12);
      scheduleBeep(190, 0.17, 0.18, 'sawtooth', 0.12);
    }

    setTimeout(() => {
      try {
        ctx.close?.();
      } catch {
        // ignore
      }
    }, 600);
    return true;
  } catch {
    return false;
  }
}

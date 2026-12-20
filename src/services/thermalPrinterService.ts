import { formatMXN } from '../utils/storage';
import { toISODate } from '../utils/memberEnrich';
import { resolveTenantBrandName } from '../utils/brandUtils';
import { dispatchInDomThermalPrint } from '../components/ThermalReceiptPrint';
import {
  loadHardwareConfig,
  saveHardwareConfig,
  type PrinterHardwareConfig,
} from './hardwareConfigStore';

export interface ThermalTicketItem {
  nombre: string;
  qty: number;
  precioMXN?: number;
  subtotal?: number;
}

export interface ThermalTicketPayload {
  type?: 'venta' | 'corte' | 'prueba' | 'membresia';
  folio?: string;
  gymName?: string;
  subtitle?: string;
  socioNombre?: string;
  fechaVencimiento?: string;
  fecha?: string;
  hora?: string;
  turno?: string;
  operador?: string;
  metodo?: string;
  items?: ThermalTicketItem[];
  totalMXN?: number;
  efectivoRecibidoMXN?: number;
  cambioMXN?: number;
  corteSummary?: {
    fondoInicialMXN?: number;
    membresiasMXN?: number;
    mostradorMXN?: number;
    efectivoMXN?: number;
    efectivoMembresiasMXN?: number;
    efectivoMostradorMXN?: number;
    efectivoEgresosMXN?: number;
    transferenciaMXN?: number;
    tarjetaMXN?: number;
    transferenciaTarjetaMXN?: number;
    gastosMXN?: number;
    efectivoEsperadoMXN?: number;
    efectivoContadoMXN?: number | null;
    diferenciaMXN?: number | null;
    fondoSiguienteTurnoMXN?: number;
    efectivoRetirarMXN?: number;
    aguasSistema?: number;
    aguasFisicas?: number | null;
  };
  footerNote?: string;
}

export interface PrintTicketResult {
  ok: boolean;
  engine: 'bluetooth_escpos' | 'system_usb';
  paperWidth: '58mm' | '80mm';
  message: string;
}

interface BluetoothConnectionState {
  device: BluetoothDevice | null;
  server: BluetoothRemoteGATTServer | null;
  characteristic: BluetoothRemoteGATTCharacteristic | null;
  deviceName: string;
}

const COMMON_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  0x18f0,
  '0000ae30-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const BLUETOOTH_OFF_MESSAGE =
  'El Bluetooth de tu PC está apagado. Enciéndelo en Windows para vincular el equipo';

const btState: BluetoothConnectionState = {
  device: null,
  server: null,
  characteristic: null,
  deviceName: '',
};

let btScannerDevice: BluetoothDevice | null = null;

/** Verifica si el navegador soporta Web Bluetooth de forma segura. */
export function isWebBluetoothSupported(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      typeof (navigator as Navigator & { bluetooth?: unknown }).bluetooth !== 'undefined'
    );
  } catch {
    return false;
  }
}

/** Verifica mediante navigator.bluetooth.getAvailability() si el adaptador Bluetooth de la PC está encendido. */
export async function checkBluetoothAvailability(): Promise<{
  supported: boolean;
  available: boolean;
}> {
  if (!isWebBluetoothSupported()) {
    return { supported: false, available: false };
  }
  try {
    const btApi = (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth;
    if (typeof btApi.getAvailability !== 'function') {
      return { supported: true, available: true };
    }
    const available = await btApi.getAvailability();
    return { supported: true, available: Boolean(available) };
  } catch {
    return { supported: true, available: false };
  }
}

/** Se suscribe en tiempo real al evento availabilitychanged de Web Bluetooth. */
export function subscribeBluetoothAvailability(
  callback: (available: boolean) => void
): () => void {
  if (!isWebBluetoothSupported()) return () => {};
  try {
    const btApi = (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth;
    const handler = (ev: Event) => {
      const value = (ev as Event & { value?: boolean }).value;
      if (typeof value === 'boolean') {
        callback(value);
      } else {
        checkBluetoothAvailability().then((res) => callback(res.available));
      }
    };
    btApi.addEventListener?.('availabilitychanged', handler);
    return () => {
      try {
        btApi.removeEventListener?.('availabilitychanged', handler);
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}

/** Devuelve el estado vivo de la impresora Bluetooth vinculada. */
export function getBluetoothPrinterStatus() {
  const connected = Boolean(btState.device?.gatt?.connected && btState.characteristic);
  return {
    supported: isWebBluetoothSupported(),
    connected,
    deviceName: connected ? btState.deviceName || btState.device?.name || 'Impresora BLE' : '',
  };
}

/** Devuelve el estado vivo de la pistola escáner Bluetooth vinculada. */
export function getBluetoothScannerStatus() {
  const connected = Boolean(btScannerDevice?.gatt?.connected);
  return {
    supported: isWebBluetoothSupported(),
    connected,
    deviceName: connected ? btScannerDevice?.name || 'Escáner Bluetooth' : '',
  };
}

/** Conecta con una impresora térmica Bluetooth BLE compatible con ESC/POS. */
export async function connectBluetoothPrinter(): Promise<{
  ok: boolean;
  connected: boolean;
  bluetoothOff?: boolean;
  deviceName: string;
  message: string;
}> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      connected: false,
      deviceName: '',
      message: 'Web Bluetooth no disponible en este navegador. Usa Chrome/Edge o modo USB.',
    };
  }

  try {
    const avail = await checkBluetoothAvailability();
    if (!avail.available) {
      return {
        ok: false,
        connected: false,
        bluetoothOff: true,
        deviceName: '',
        message: BLUETOOTH_OFF_MESSAGE,
      };
    }

    const btApi = (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth;
    const device = await btApi.requestDevice({
      acceptAllDevices: true,
      optionalServices: COMMON_PRINTER_SERVICES,
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('No se pudo abrir sesión GATT en la impresora.');
    }

    const services = await server.getPrimaryServices();
    let writableChar: BluetoothRemoteGATTCharacteristic | null = null;

    for (const service of services) {
      const chars = await service.getCharacteristics();
      const found = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
      if (found) {
        writableChar = found;
        break;
      }
    }

    if (!writableChar) {
      throw new Error('El dispositivo Bluetooth no expone un canal de escritura ESC/POS.');
    }

    btState.device = device;
    btState.server = server;
    btState.characteristic = writableChar;
    btState.deviceName = device.name || 'Impresora Térmica BLE';

    device.addEventListener?.('gattserverdisconnected', () => {
      btState.characteristic = null;
      btState.server = null;
      saveHardwareConfig({
        printer: {
          ...loadHardwareConfig().printer,
          bluetoothConnected: false,
        },
      });
    });

    saveHardwareConfig({
      printer: {
        ...loadHardwareConfig().printer,
        mode: 'bluetooth_escpos',
        bluetoothDeviceName: btState.deviceName,
        bluetoothConnected: true,
      },
    });

    return {
      ok: true,
      connected: true,
      deviceName: btState.deviceName,
      message: `Impresora vinculada: ${btState.deviceName}`,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'No se pudo vincular por Bluetooth.';
    return {
      ok: false,
      connected: false,
      deviceName: '',
      message: errMsg,
    };
  }
}

/** Vincula y supervisa una pistola escáner Bluetooth real con detección de desconexión GATT. */
export async function connectBluetoothScannerDevice(): Promise<{
  ok: boolean;
  connected: boolean;
  bluetoothOff?: boolean;
  deviceName: string;
  message: string;
}> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      connected: false,
      deviceName: '',
      message: 'Web Bluetooth no disponible en este navegador. Usa modo USB HID.',
    };
  }

  try {
    const avail = await checkBluetoothAvailability();
    if (!avail.available) {
      return {
        ok: false,
        connected: false,
        bluetoothOff: true,
        deviceName: '',
        message: BLUETOOTH_OFF_MESSAGE,
      };
    }

    const btApi = (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth;
    const device = await btApi.requestDevice({
      acceptAllDevices: true,
      optionalServices: [
        '000018f0-0000-1000-8000-00805f9b34fb',
        '0000ff00-0000-1000-8000-00805f9b34fb',
        '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      ],
    });

    if (device.gatt) {
      try {
        await device.gatt.connect();
      } catch {
        // HID Bluetooth scanners frequently operate via OS HID without writable GATT
      }
    }

    btScannerDevice = device;
    const deviceName = device.name || 'Pistola Escáner Bluetooth';

    device.addEventListener?.('gattserverdisconnected', () => {
      if (btScannerDevice === device) {
        btScannerDevice = null;
      }
      saveHardwareConfig({
        barcode: {
          ...loadHardwareConfig().barcode,
          connected: false,
        },
      });
    });

    saveHardwareConfig({
      barcode: {
        ...loadHardwareConfig().barcode,
        mode: 'bluetooth',
        connected: true,
        deviceLabel: deviceName,
      },
    });

    return {
      ok: true,
      connected: true,
      deviceName,
      message: `Escáner vinculado: ${deviceName}`,
    };
  } catch (err) {
    return {
      ok: false,
      connected: false,
      deviceName: '',
      message: err instanceof Error ? err.message : 'No se pudo vincular el escáner Bluetooth.',
    };
  }
}

/** Desconecta manualmente la impresora Bluetooth actual. */
export function disconnectBluetoothPrinter(): void {
  try {
    if (btState.device?.gatt?.connected) {
      btState.device.gatt.disconnect();
    }
  } catch {
    // ignore
  } finally {
    btState.characteristic = null;
    btState.server = null;
    btState.device = null;
    btState.deviceName = '';
    saveHardwareConfig({
      printer: {
        ...loadHardwareConfig().printer,
        bluetoothConnected: false,
      },
    });
  }
}

function sanitizeAscii(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function padTicketColumns(left: string, right: string, width: number): string {
  const cleanL = sanitizeAscii(left);
  const cleanR = sanitizeAscii(right);
  const spaceCount = Math.max(1, width - cleanL.length - cleanR.length);
  if (cleanL.length + 1 + cleanR.length > width) {
    const clippedL = cleanL.slice(0, Math.max(4, width - cleanR.length - 1));
    return `${clippedL} ${cleanR}`;
  }
  return `${cleanL}${' '.repeat(spaceCount)}${cleanR}`;
}

/** Genera el buffer binario estándar ESC/POS (58mm / 80mm) listo para impresora térmica. */
export function buildEscPosTicketBytes(
  ticket: ThermalTicketPayload,
  paperWidth: '58mm' | '80mm' = '58mm'
): Uint8Array {
  const cols = paperWidth === '80mm' ? 48 : 32;
  const divider = '-'.repeat(cols);
  const bytes: number[] = [];

  const pushBytes = (...arr: number[]) => bytes.push(...arr);
  const pushText = (txt: string) => {
    const ascii = sanitizeAscii(txt);
    for (let i = 0; i < ascii.length; i += 1) {
      bytes.push(ascii.charCodeAt(i));
    }
    bytes.push(0x0a);
  };

  // ESC @ (Init)
  pushBytes(0x1b, 0x40);
  // Center + Bold On
  pushBytes(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
  pushText(resolveTenantBrandName(ticket?.gymName));
  pushBytes(0x1b, 0x45, 0x00);
  if (ticket.subtitle) pushText(ticket.subtitle);
  pushText(
    ticket.type === 'corte'
      ? 'CORTE DE CAJA'
      : ticket.type === 'prueba'
      ? 'TICKET DE PRUEBA'
      : 'TICKET DE VENTA'
  );
  pushText(`${ticket.fecha || toISODate()} ${ticket.hora || ''}`.trim());
  if (ticket.folio) pushText(`Folio: ${ticket.folio}`);

  // Left Align
  pushBytes(0x1b, 0x61, 0x00);
  pushText(divider);
  if (ticket.turno) pushText(padTicketColumns('Turno:', ticket.turno, cols));
  if (ticket.operador) pushText(padTicketColumns('Operador:', ticket.operador, cols));
  if (ticket.turno || ticket.operador) pushText(divider);

  if (ticket.type === 'corte' && ticket.corteSummary) {
    const c = ticket.corteSummary;
    pushText(padTicketColumns('+ Fondo inicial', formatMXN(c.fondoInicialMXN || 0), cols));
    pushText(padTicketColumns('+ Ingresos Efectivo', formatMXN(c.efectivoMXN || 0), cols));
    if (c.efectivoMembresiasMXN !== undefined) {
      pushText(padTicketColumns('  Membresias Efec.', formatMXN(c.efectivoMembresiasMXN || 0), cols));
    }
    if (c.efectivoMostradorMXN !== undefined) {
      pushText(padTicketColumns('  Productos Efec.', formatMXN(c.efectivoMostradorMXN || 0), cols));
    }
    pushText(
      padTicketColumns(
        '- Egresos Efectivo',
        `-${formatMXN(c.efectivoEgresosMXN ?? c.gastosMXN ?? 0)}`,
        cols
      )
    );
    pushText(divider);
    pushBytes(0x1b, 0x45, 0x01);
    pushText(padTicketColumns('EFECTIVO ESPERADO', formatMXN(c.efectivoEsperadoMXN || 0), cols));
    pushBytes(0x1b, 0x45, 0x00);
    if (c.efectivoContadoMXN !== null && c.efectivoContadoMXN !== undefined) {
      pushText(padTicketColumns('Efectivo contado', formatMXN(c.efectivoContadoMXN), cols));
    }
    if (c.diferenciaMXN !== null && c.diferenciaMXN !== undefined) {
      pushText(padTicketColumns('Diferencia', formatMXN(c.diferenciaMXN), cols));
    }
    if (c.fondoSiguienteTurnoMXN !== undefined) {
      pushText(padTicketColumns('Fondo sig. turno', formatMXN(c.fondoSiguienteTurnoMXN), cols));
    }
    if (c.efectivoRetirarMXN !== undefined) {
      pushText(padTicketColumns('Efectivo a retirar', formatMXN(c.efectivoRetirarMXN), cols));
    }
    pushText(divider);
    if (c.transferenciaMXN !== undefined || c.tarjetaMXN !== undefined) {
      pushText(padTicketColumns('Digital Transf.', formatMXN(c.transferenciaMXN || 0), cols));
      pushText(padTicketColumns('Digital Tarjeta', formatMXN(c.tarjetaMXN || 0), cols));
    } else {
      pushText(padTicketColumns('Transf / Tarjeta', formatMXN(c.transferenciaTarjetaMXN || 0), cols));
    }
    if (c.aguasSistema !== undefined) {
      pushText(padTicketColumns('Aguas sistema', `${c.aguasSistema} u.`, cols));
    }
    if (c.aguasFisicas !== null && c.aguasFisicas !== undefined) {
      pushText(padTicketColumns('Aguas fisicas', `${c.aguasFisicas} u.`, cols));
    }
  } else {
    const items = ticket.items || [];
    items.forEach((it) => {
      const sub = it.subtotal ?? (Number(it.precioMXN) || 0) * (Number(it.qty) || 1);
      pushText(padTicketColumns(`${it.qty}x ${it.nombre}`, formatMXN(sub), cols));
    });
    pushText(divider);
    pushBytes(0x1b, 0x45, 0x01);
    pushText(padTicketColumns('TOTAL', formatMXN(ticket.totalMXN || 0), cols));
    pushBytes(0x1b, 0x45, 0x00);
    if (ticket.metodo) pushText(padTicketColumns('Metodo:', ticket.metodo, cols));
    if (typeof ticket.efectivoRecibidoMXN === 'number' && ticket.efectivoRecibidoMXN > 0) {
      pushText(padTicketColumns('Recibido:', formatMXN(ticket.efectivoRecibidoMXN), cols));
    }
    if (typeof ticket.cambioMXN === 'number' && ticket.cambioMXN >= 0) {
      pushText(padTicketColumns('Cambio:', formatMXN(ticket.cambioMXN), cols));
    }
  }

  pushText(divider);
  pushBytes(0x1b, 0x61, 0x01);
  pushText(ticket.footerNote || 'Gracias por entrenar con nosotros!');
  pushBytes(0x0a, 0x0a, 0x0a, 0x0a);
  // GS V 66 0 (Partial cut)
  pushBytes(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
}

async function sendEscPosToBluetooth(bytes: Uint8Array): Promise<void> {
  if (!btState.characteristic || !btState.device?.gatt?.connected) {
    throw new Error('No hay una impresora Bluetooth conectada.');
  }
  const chunkSize = 20;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.slice(offset, offset + chunkSize);
    if (btState.characteristic.properties.writeWithoutResponse && btState.characteristic.writeValueWithoutResponse) {
      await btState.characteristic.writeValueWithoutResponse(chunk);
    } else {
      await btState.characteristic.writeValue(chunk);
    }
  }
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildThermalPrintHtml(
  ticket: ThermalTicketPayload,
  paperWidth: '58mm' | '80mm'
): string {
  const widthCss = paperWidth === '80mm' ? '80mm' : '58mm';
  const fontSize = paperWidth === '80mm' ? '12px' : '11px';
  const gymName = escapeHtml(resolveTenantBrandName(ticket?.gymName));
  const title =
    ticket.type === 'corte'
      ? 'CORTE DE CAJA'
      : ticket.type === 'prueba'
      ? 'TICKET DE PRUEBA'
      : 'TICKET DE VENTA';

  let bodyRows = '';
  if (ticket.type === 'corte' && ticket.corteSummary) {
    const c = ticket.corteSummary;
    bodyRows = `
      <tr><td>+ Fondo inicial</td><td class="r">${escapeHtml(formatMXN(c.fondoInicialMXN || 0))}</td></tr>
      <tr><td>+ Ingresos efectivo</td><td class="r">${escapeHtml(formatMXN(c.efectivoMXN || 0))}</td></tr>
      ${
        c.efectivoMembresiasMXN !== undefined
          ? `<tr><td class="muted">&nbsp;&nbsp;Membresías efec.</td><td class="r muted">${escapeHtml(formatMXN(c.efectivoMembresiasMXN || 0))}</td></tr>`
          : ''
      }
      ${
        c.efectivoMostradorMXN !== undefined
          ? `<tr><td class="muted">&nbsp;&nbsp;Productos efec.</td><td class="r muted">${escapeHtml(formatMXN(c.efectivoMostradorMXN || 0))}</td></tr>`
          : ''
      }
      <tr><td>- Egresos efectivo</td><td class="r">-${escapeHtml(formatMXN(c.efectivoEgresosMXN ?? c.gastosMXN ?? 0))}</td></tr>
      <tr><td colspan="2"><hr/></td></tr>
      <tr class="tot"><td>EFECTIVO ESPERADO</td><td class="r">${escapeHtml(formatMXN(c.efectivoEsperadoMXN || 0))}</td></tr>
      ${
        c.efectivoContadoMXN !== null && c.efectivoContadoMXN !== undefined
          ? `<tr><td>Efectivo contado</td><td class="r">${escapeHtml(formatMXN(c.efectivoContadoMXN))}</td></tr>`
          : ''
      }
      ${
        c.diferenciaMXN !== null && c.diferenciaMXN !== undefined
          ? `<tr><td>Diferencia caja</td><td class="r">${escapeHtml(formatMXN(c.diferenciaMXN))}</td></tr>`
          : ''
      }
      ${
        c.fondoSiguienteTurnoMXN !== undefined
          ? `<tr><td>Fondo sig. turno</td><td class="r">${escapeHtml(formatMXN(c.fondoSiguienteTurnoMXN))}</td></tr>`
          : ''
      }
      ${
        c.efectivoRetirarMXN !== undefined
          ? `<tr class="tot"><td>Efectivo a retirar</td><td class="r">${escapeHtml(formatMXN(c.efectivoRetirarMXN))}</td></tr>`
          : ''
      }
      <tr><td colspan="2"><hr/></td></tr>
      ${
        c.transferenciaMXN !== undefined || c.tarjetaMXN !== undefined
          ? `<tr><td>Digital Transferencia</td><td class="r">${escapeHtml(formatMXN(c.transferenciaMXN || 0))}</td></tr>
             <tr><td>Digital Tarjeta</td><td class="r">${escapeHtml(formatMXN(c.tarjetaMXN || 0))}</td></tr>`
          : `<tr><td>Transf / Tarjeta</td><td class="r">${escapeHtml(formatMXN(c.transferenciaTarjetaMXN || 0))}</td></tr>`
      }
      ${
        c.aguasSistema !== undefined
          ? `<tr><td>Aguas sistema</td><td class="r">${escapeHtml(c.aguasSistema)} u.</td></tr>`
          : ''
      }
      ${
        c.aguasFisicas !== null && c.aguasFisicas !== undefined
          ? `<tr><td>Aguas físicas cierre</td><td class="r">${escapeHtml(c.aguasFisicas)} u.</td></tr>`
          : ''
      }
    `;
  } else {
    const itemRows = (ticket.items || [])
      .map((it) => {
        const sub = it.subtotal ?? (Number(it.precioMXN) || 0) * (Number(it.qty) || 1);
        return `<tr><td>${escapeHtml(it.qty)}× ${escapeHtml(it.nombre)}</td><td class="r">${escapeHtml(
          formatMXN(sub)
        )}</td></tr>`;
      })
      .join('');
    bodyRows = `
      ${itemRows}
      <tr><td colspan="2"><hr/></td></tr>
      <tr class="tot"><td>TOTAL</td><td class="r">${escapeHtml(formatMXN(ticket.totalMXN || 0))}</td></tr>
      ${ticket.metodo ? `<tr><td>Método</td><td class="r">${escapeHtml(ticket.metodo)}</td></tr>` : ''}
      ${
        typeof ticket.efectivoRecibidoMXN === 'number' && ticket.efectivoRecibidoMXN > 0
          ? `<tr><td>Recibido</td><td class="r">${escapeHtml(formatMXN(ticket.efectivoRecibidoMXN))}</td></tr>`
          : ''
      }
      ${
        typeof ticket.cambioMXN === 'number' && ticket.cambioMXN >= 0
          ? `<tr><td>Cambio</td><td class="r">${escapeHtml(formatMXN(ticket.cambioMXN))}</td></tr>`
          : ''
      }
      ${
        ticket.fechaVencimiento
          ? `<tr><td>Vence el</td><td class="r"><strong>${escapeHtml(ticket.fechaVencimiento)}</strong></td></tr>`
          : ''
      }
    `;
  }

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${gymName} - ${title}</title>
    <style>
      @page { size: ${widthCss} auto; margin: 0; }
      @media print {
        html, body { width: ${widthCss}; margin: 0 !important; padding: 0 !important; }
      }
      * { box-sizing: border-box; }
      body {
        width: ${widthCss};
        margin: 0 auto;
        padding: 3mm 2.5mm 6mm;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: ${fontSize};
        line-height: 1.35;
        color: #000;
        background: #fff;
      }
      h1 { margin: 0; font-size: 14px; font-weight: 900; text-align: center; text-transform: uppercase; }
      .c { text-align: center; }
      .muted { font-size: 10px; }
      hr { border: none; border-top: 1px dashed #222; margin: 5px 0; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0; vertical-align: top; }
      td.r { text-align: right; white-space: nowrap; padding-left: 6px; }
      tr.tot td { font-size: 13px; font-weight: 900; padding-top: 3px; }
    </style>
  </head>
  <body>
    <h1>${gymName}</h1>
    ${ticket.subtitle ? `<div class="c muted">${escapeHtml(ticket.subtitle)}</div>` : ''}
    <div class="c"><strong>${title}</strong></div>
    <div class="c muted">${escapeHtml(ticket.fecha || toISODate())} ${escapeHtml(ticket.hora || '')}</div>
    ${ticket.folio ? `<div class="c muted">Folio: ${escapeHtml(ticket.folio)}</div>` : ''}
    <hr/>
    ${
      ticket.turno || ticket.operador
        ? `<table>
            ${ticket.turno ? `<tr><td>Turno</td><td class="r">${escapeHtml(ticket.turno)}</td></tr>` : ''}
            ${ticket.operador ? `<tr><td>Operador</td><td class="r">${escapeHtml(ticket.operador)}</td></tr>` : ''}
          </table><hr/>`
        : ''
    }
    <table>${bodyRows}</table>
    <hr/>
    <div class="c muted">${escapeHtml(ticket.footerNote || '¡Gracias por entrenar con nosotros!')}</div>
  </body>
</html>`;
}

/** Imprime un ticket térmico mediante Bluetooth ESC/POS o rollo térmico USB/Sistema (58mm / 80mm). */
export async function printThermalTicket(
  ticket: ThermalTicketPayload,
  printerOverride?: Partial<PrinterHardwareConfig>
): Promise<PrintTicketResult> {
  const cfg = {
    ...loadHardwareConfig().printer,
    ...(printerOverride || {}),
  };
  const paperWidth: '58mm' | '80mm' = cfg.paperWidth === '80mm' ? '80mm' : '58mm';

  const nowHora =
    ticket.hora ||
    new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
    });
  const normalizedTicket: ThermalTicketPayload = {
    ...ticket,
    fecha: ticket.fecha || toISODate(),
    hora: nowHora,
    folio: ticket.folio || `TK-${Date.now().toString().slice(-5)}`,
  };

  // Attempt Bluetooth ESC/POS first when selected & linked
  if (cfg.mode === 'bluetooth_escpos' && btState.characteristic && btState.device?.gatt?.connected) {
    try {
      const escposBytes = buildEscPosTicketBytes(normalizedTicket, paperWidth);
      await sendEscPosToBluetooth(escposBytes);
      return {
        ok: true,
        engine: 'bluetooth_escpos',
        paperWidth,
        message: `Ticket enviado por Bluetooth (${btState.deviceName || 'ESC/POS'} · ${paperWidth}).`,
      };
    } catch (err) {
      // Fall through cleanly to USB/System print if BLE drops mid-shift
      console.warn('[ThermalPrinter BLE fallback]', err);
    }
  }

  // USB / Bluetooth Windows Default Printer via in-DOM @media print sheet (58mm / 80mm)
  try {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const printRoot = document.getElementById('jso-thermal-print-root');
      if (printRoot) {
        dispatchInDomThermalPrint(normalizedTicket, paperWidth);
        return {
          ok: true,
          engine: 'system_usb',
          paperWidth,
          message: `Ticket térmico ${paperWidth} enviado a impresora predeterminada.`,
        };
      }
    }

    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      const win = window.open('', '_blank', 'width=380,height=620');
      if (win && win.document) {
        win.document.open();
        win.document.write(buildThermalPrintHtml(normalizedTicket, paperWidth));
        win.document.close();
        win.focus?.();
        setTimeout(() => {
          try {
            win.print?.();
          } catch {
            // ignore
          }
        }, 80);
        return {
          ok: true,
          engine: 'system_usb',
          paperWidth,
          message: `Ticket listo en formato térmico ${paperWidth} (USB / Sistema).`,
        };
      }
    }

    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      return {
        ok: true,
        engine: 'system_usb',
        paperWidth,
        message: `Ventana de impresión del sistema abierta (${paperWidth}).`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      engine: 'system_usb',
      paperWidth,
      message: err instanceof Error ? err.message : 'No se pudo iniciar la impresión.',
    };
  }

  return {
    ok: false,
    engine: 'system_usb',
    paperWidth,
    message: 'Entorno sin interfaz gráfica de impresión.',
  };
}

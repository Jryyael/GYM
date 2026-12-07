import React, { useEffect, useState } from 'react';
import {
  Barcode,
  Bluetooth,
  CheckCircle2,
  Cpu,
  Printer,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  loadHardwareConfig,
  saveHardwareConfig,
} from '../services/hardwareConfigStore';
import {
  getBridgeDevices,
  openBridgeTurnstile,
} from '../services/hardwareBridge';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothPrinterStatus,
  isWebBluetoothSupported,
  printThermalTicket,
} from '../services/thermalPrinterService';
import {
  connectAccessHardware,
  triggerTurnstileOpen,
} from '../services/accessHardwareService';

export default function HardwarePeripheralsPanel({
  gymConfig,
  products = [],
  theme,
  onSaveHardwareConfig,
  onSimulateFingerprint,
}) {
  const [hwConfig, setHwConfig] = useState(() =>
    loadHardwareConfig(gymConfig?.hardwareConfig)
  );
  const [testBarcodeValue, setTestBarcodeValue] = useState(
    () => products.find((p) => p.barcode)?.barcode || '7501000100014'
  );
  const [printerFeedback, setPrinterFeedback] = useState('');
  const [accessFeedback, setAccessFeedback] = useState('');
  const [detectedDevices, setDetectedDevices] = useState({
    online: false,
    comPorts: [],
    printers: [],
    biometricReaders: [],
  });
  const [isBusy, setIsBusy] = useState(false);

  const btStatus = getBluetoothPrinterStatus();
  const btSupported = isWebBluetoothSupported();

  const refreshBridgeDevices = async () => {
    const res = await getBridgeDevices().catch(() => null);
    if (res?.online) {
      setDetectedDevices({
        online: true,
        comPorts: res.comPorts || [],
        printers: res.printers || [],
        biometricReaders: res.biometricReaders || [],
      });
    }
  };

  useEffect(() => {
    refreshBridgeDevices();
  }, []);

  const updateAndPersist = (section, patch) => {
    const nextMerged = saveHardwareConfig({
      [section]: {
        ...hwConfig[section],
        ...patch,
      },
    });
    setHwConfig(nextMerged);
    onSaveHardwareConfig?.(nextMerged);
    return nextMerged;
  };

  const handleSimulatedBarcodeTest = () => {
    const clean = String(testBarcodeValue || '').trim();
    if (!clean || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('gymflow:simulate-barcode', { detail: { code: clean } })
    );
  };

  const handlePairBluetooth = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setPrinterFeedback('');
    try {
      const res = await connectBluetoothPrinter();
      updateAndPersist('printer', {
        mode: res.connected ? 'bluetooth_escpos' : hwConfig.printer.mode,
        bluetoothDeviceName: res.deviceName || hwConfig.printer.bluetoothDeviceName,
        bluetoothConnected: res.connected,
      });
      setPrinterFeedback(res.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleTestTicketPrint = async () => {
    setPrinterFeedback('');
    const res = await printThermalTicket(
      {
        type: 'prueba',
        gymName: gymConfig?.nombreGym || 'J$O',
        subtitle: 'Prueba de Impresora Térmica',
        turno: 'Matutino',
        operador: 'Admin Hardware',
        metodo: 'Efectivo',
        items: [
          { nombre: 'Agua Natural 1 L', qty: 1, precioMXN: 20, subtotal: 20 },
          { nombre: 'Scoop Proteína Isolate', qty: 1, precioMXN: 55, subtotal: 55 },
        ],
        totalMXN: 75,
        efectivoRecibidoMXN: 100,
        cambioMXN: 25,
      },
      hwConfig.printer
    );
    setPrinterFeedback(res.message);
  };

  const handleConnectAccessDevice = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setAccessFeedback('');
    try {
      const res = await connectAccessHardware(hwConfig.accessHardware);
      updateAndPersist('accessHardware', { connected: res.connected });
      setAccessFeedback(res.message);
    } finally {
      setIsBusy(false);
    }
  };

  const handleTestTurnstilePulse = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setAccessFeedback('');
    try {
      const res = await triggerTurnstileOpen('Prueba desde Ajustes', hwConfig.accessHardware);
      setAccessFeedback(res.message);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-neutral-950">
            Hardware y Periféricos
          </h2>
          <p className="text-xs text-neutral-500">
            Configura lector de código de barras HID, impresora térmica 58mm/80mm y adaptador universal de torniquete y huella.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-50 px-3 py-1 text-[11px] font-bold text-neutral-700">
          <Cpu className="h-3.5 w-3.5" /> Guardado automático local
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Tarjeta 1: Lector de Código de Barras */}
        <article className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-neutral-950 p-2 text-white">
                <Barcode className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-950">
                  Lector de Código de Barras
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Pistola USB / Bluetooth HID (&lt;50ms + Enter)
                </p>
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-2.5 text-xs font-semibold text-neutral-800 cursor-pointer">
              <span>Check-in instantáneo con QR/ID de socio</span>
              <input
                type="checkbox"
                checked={hwConfig.barcode.checkinOnMemberScan !== false}
                onChange={(e) =>
                  updateAndPersist('barcode', { checkinOnMemberScan: e.target.checked })
                }
                className="h-4 w-4 accent-neutral-950 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-2.5 text-xs font-semibold text-neutral-800 cursor-pointer">
              <span>Abrir ventana de cobro al escanear</span>
              <input
                type="checkbox"
                checked={hwConfig.barcode.autoOpenPosOnScan}
                onChange={(e) =>
                  updateAndPersist('barcode', { autoOpenPosOnScan: e.target.checked })
                }
                className="h-4 w-4 accent-neutral-950 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-2.5 text-xs font-semibold text-neutral-800 cursor-pointer">
              <span>Sonido beep al escanear</span>
              <input
                type="checkbox"
                checked={hwConfig.barcode.playBeepOnScan}
                onChange={(e) =>
                  updateAndPersist('barcode', { playBeepOnScan: e.target.checked })
                }
                className="h-4 w-4 accent-neutral-950 cursor-pointer"
              />
            </label>

            <div>
              <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                Código para prueba simulada
              </label>
              <input
                type="text"
                value={testBarcodeValue}
                onChange={(e) => setTestBarcodeValue(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-mono font-bold text-neutral-950"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSimulatedBarcodeTest}
            style={theme?.buttonStyle}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            Probar Escaneo Simulado
          </button>
        </article>

        {/* Tarjeta 2: Impresora de Tickets */}
        <article className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-neutral-950 p-2 text-white">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-950">
                  Impresora de Tickets
                </h3>
                <p className="text-[11px] text-neutral-500">
                  ESC/POS Bluetooth o Driver USB Windows
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                Modo de conexión
              </label>
              <select
                value={hwConfig.printer.mode}
                onChange={(e) => updateAndPersist('printer', { mode: e.target.value })}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-950"
              >
                <option value="system_usb">USB / Sistema (@media print)</option>
                <option value="bluetooth_escpos">Bluetooth ESC/POS (Directo)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-[11px] font-bold text-neutral-600">
                  Impresora Térmica Predeterminada
                </label>
                <button
                  type="button"
                  onClick={refreshBridgeDevices}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-2.5 w-2.5" /> Detectar
                </button>
              </div>
              <select
                aria-label="Impresora Térmica Predeterminada"
                value={hwConfig.printer.usbDeviceLabel || ''}
                onChange={(e) =>
                  updateAndPersist('printer', {
                    usbDeviceLabel: e.target.value,
                    usbConnected: Boolean(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-950"
              >
                <option value="">
                  {detectedDevices.printers.length > 0
                    ? 'Predeterminada de Windows (Auto)'
                    : 'Predeterminada del sistema (Driver USB)'}
                </option>
                {detectedDevices.printers.map((pr) => (
                  <option key={pr.name} value={pr.name}>
                    {pr.name} {pr.isDefault ? '(Predeterminada)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                Ancho del rollo térmico
              </label>
              <div className="grid grid-cols-2 gap-2">
                {['58mm', '80mm'].map((width) => (
                  <button
                    key={width}
                    type="button"
                    onClick={() => updateAndPersist('printer', { paperWidth: width })}
                    className={`rounded-xl border py-1.5 text-xs font-mono font-bold cursor-pointer ${
                      hwConfig.printer.paperWidth === width
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    {width}
                  </button>
                ))}
              </div>
            </div>

            {hwConfig.printer.mode === 'bluetooth_escpos' && (
              <div className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-700">Estado BLE:</span>
                  <span
                    className={`font-bold ${
                      btStatus.connected ? 'text-emerald-700' : 'text-neutral-500'
                    }`}
                  >
                    {btStatus.connected ? btStatus.deviceName : 'Sin vincular'}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy || !btSupported}
                    onClick={handlePairBluetooth}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-950 bg-neutral-950 px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Bluetooth className="h-3 w-3" /> Vincular Bluetooth
                  </button>
                  {btStatus.connected && (
                    <button
                      type="button"
                      onClick={() => {
                        disconnectBluetoothPrinter();
                        updateAndPersist('printer', { bluetoothConnected: false });
                        setPrinterFeedback('Impresora Bluetooth desconectada.');
                      }}
                      className="rounded-lg border border-neutral-300 px-2 py-1 text-[11px] font-semibold text-neutral-700 cursor-pointer"
                    >
                      Soltar
                    </button>
                  )}
                </div>
                {!btSupported && (
                  <p className="text-[10px] text-amber-800">
                    Navegador sin Web Bluetooth. Usa Chrome/Edge o modo USB / Sistema.
                  </p>
                )}
              </div>
            )}

            {printerFeedback && (
              <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                {printerFeedback}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleTestTicketPrint}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white py-2 text-xs font-bold text-neutral-950 hover:border-neutral-950 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir Ticket de Prueba
          </button>
        </article>

        {/* Tarjeta 3: Torniquete y Lector de Huella */}
        <article className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3.5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-neutral-950 p-2 text-white">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-neutral-950">
                    Torniquete y Lector de Huella
                  </h3>
                  <p className="text-[11px] text-neutral-500">
                    Adaptador universal multi-modelo
                  </p>
                </div>
              </div>
              {hwConfig.accessHardware.connected && (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                Protocolo / Modelo
              </label>
              <select
                value={hwConfig.accessHardware.protocol}
                onChange={(e) =>
                  updateAndPersist('accessHardware', {
                    protocol: e.target.value,
                    connected: e.target.value === 'simulator',
                  })
                }
                className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-950"
              >
                <option value="bridge_sdk">Puente Local SDK Huella (localhost:5000 / 3000)</option>
                <option value="usb_serial_relay">USB Serial / Arduino / Relé COM (COM1-COM20)</option>
                <option value="ip_webhook">Webhook HTTP / ZKTeco / AccessPRO</option>
                <option value="simulator">Modo Simulador</option>
              </select>
            </div>

            {hwConfig.accessHardware.protocol === 'ip_webhook' ? (
              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Webhook HTTP Local / IP
                  </label>
                  <input
                    type="text"
                    value={hwConfig.accessHardware.ipWebhookUrl || 'http://localhost:5000/open-turnstile'}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { ipWebhookUrl: e.target.value })
                    }
                    placeholder="http://localhost:5000/open-turnstile"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-mono text-neutral-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Comando serial / payload
                  </label>
                  <input
                    type="text"
                    value={hwConfig.accessHardware.serialCommand || 'OPEN'}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { serialCommand: e.target.value })
                    }
                    placeholder="OPEN / 1"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-mono text-neutral-950"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Puerto COM del Torniquete
                  </label>
                  <select
                    aria-label="Puerto COM del Torniquete"
                    value={hwConfig.accessHardware.portOrEndpoint || 'COM5'}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { portOrEndpoint: e.target.value })
                    }
                    className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
                  >
                    <option value="AUTO">AUTO</option>
                    {detectedDevices.comPorts.map((cp) => (
                      <option key={`det-${cp.port}`} value={cp.port}>
                        {cp.label || cp.port} ✓
                      </option>
                    ))}
                    {Array.from({ length: 20 }, (_, i) => `COM${i + 1}`)
                      .filter((c) => !detectedDevices.comPorts.some((d) => d.port === c))
                      .map((com) => (
                        <option key={com} value={com}>
                          {com}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Baudios
                  </label>
                  <select
                    value={Number(hwConfig.accessHardware.baudRate) || 9600}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { baudRate: Number(e.target.value) || 9600 })
                    }
                    className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
                  >
                    <option value={9600}>9600</option>
                    <option value={115200}>115200</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Comando serial
                  </label>
                  <input
                    type="text"
                    value={hwConfig.accessHardware.serialCommand || 'OPEN'}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { serialCommand: e.target.value })
                    }
                    placeholder="OPEN / 1"
                    className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 mb-1">
                    Pulso (ms)
                  </label>
                  <input
                    type="number"
                    min={200}
                    max={5000}
                    value={hwConfig.accessHardware.pulseMs || 600}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', {
                        pulseMs: Math.max(200, Number(e.target.value) || 600),
                      })
                    }
                    className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono text-neutral-950"
                  />
                </div>
              </div>
            )}

            {accessFeedback && (
              <p className="text-[11px] font-semibold text-neutral-800 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5">
                {accessFeedback}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleConnectAccessDevice}
              className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
            >
              Conectar / Verificar Dispositivo
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                if (isBusy) return;
                setIsBusy(true);
                setAccessFeedback('');
                try {
                  const bridgeRes = await openBridgeTurnstile({
                    port: hwConfig.accessHardware.portOrEndpoint || 'COM5',
                    baudRate: Number(hwConfig.accessHardware.baudRate) || 9600,
                    command: hwConfig.accessHardware.serialCommand || 'OPEN',
                    pulseMs: Number(hwConfig.accessHardware.pulseMs) || 600,
                    reason: 'Probar Torniquete Ahora',
                  });
                  if (bridgeRes?.ok) {
                    setAccessFeedback(bridgeRes.message);
                  } else {
                    const res = await triggerTurnstileOpen(
                      'Probar Torniquete Ahora',
                      hwConfig.accessHardware
                    );
                    setAccessFeedback(res.message);
                  }
                } finally {
                  setIsBusy(false);
                }
              }}
              style={theme?.buttonStyle}
              className="w-full rounded-xl py-2 text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              Probar Torniquete Ahora
            </button>
            {onSimulateFingerprint && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onSimulateFingerprint}
                className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
              >
                Simular / Probar lectura de huella
              </button>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}

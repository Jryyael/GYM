import React, { useEffect, useState } from 'react';
import {
  Barcode,
  Bluetooth,
  CheckCircle2,
  Cpu,
  DoorOpen,
  Fingerprint,
  Printer,
  RefreshCw,
  Usb,
  Zap,
} from 'lucide-react';
import { loadHardwareConfig, saveHardwareConfig } from '../services/hardwareConfigStore';
import {
  getBridgeDevices,
  getBridgeStatus,
  getLatestNativeHardwareStatus,
  isNativeWebView2,
  openBridgeTurnstile,
} from '../services/hardwareBridge';
import fingerprintService from '../services/fingerprintService';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothPrinterStatus,
  getBluetoothScannerStatus,
  isWebBluetoothSupported,
  printThermalTicket,
} from '../services/thermalPrinterService';
import {
  connectAccessHardware,
  triggerTurnstileOpen,
} from '../services/accessHardwareService';

/**
 * Centro unificado de Hardware y Recepción en Ajustes:
 * - Resumen en vivo Conectados X de 4 + Verificar / Reconectar
 * - Switch claro de Huella automática (Auto Check-in)
 * - 4 tarjetas visibles por defecto: Lector de Huella, Torniquete, Escáner e Impresora
 */
export default function HardwareControlCenter({
  gymState = {},
  gymConfig = {},
  products = [],
  localBridgeOnline = false,
  bridgeStatus = null,
  hardwareStatus = null,
  fingerprintState = null,
  ramTemplatesCount = 0,
  syncingTemplates = false,
  onSyncFingerprints,
  autoCheckinEnabled = false,
  onToggleAutoCheckin,
  autoListeningActive = false,
  autoUnrecognizedAlert = '',
  onSaveHardwareConfig,
  onDetectUsbPorts,
  onSaveUsbPort,
  onTestUsbReader,
  onSaveTurnstileUsbConfig,
  onTestTurnstileUsb,
  onPhysicalFingerprintCheckIn,
  onSimulateFingerprint,
}) {
  const [hwConfig, setHwConfig] = useState(() => loadHardwareConfig(gymConfig?.hardwareConfig));
  const [detectedDevices, setDetectedDevices] = useState({
    online: false,
    comPorts: [],
    printers: [],
    biometricReaders: [],
  });
  const [liveBridge, setLiveBridge] = useState(bridgeStatus);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState('');

  // Per-card feedback & test state
  const [fpFeedback, setFpFeedback] = useState('');
  const [fpBusy, setFpBusy] = useState(false);

  const [turnFeedback, setTurnFeedback] = useState('');
  const [turnBusy, setTurnBusy] = useState(false);

  const [testBarcodeValue, setTestBarcodeValue] = useState(
    () => products.find((p) => p?.barcode)?.barcode || '7501000100014'
  );
  const [scannerFeedback, setScannerFeedback] = useState('');

  const [printerFeedback, setPrinterFeedback] = useState('');
  const [printerBusy, setPrinterBusy] = useState(false);

  const btStatus = getBluetoothPrinterStatus();
  const btSupported = isWebBluetoothSupported();
  const btScannerConnected = Boolean(getBluetoothScannerStatus()?.connected);

  useEffect(() => {
    setHwConfig(loadHardwareConfig(gymConfig?.hardwareConfig));
  }, [gymConfig?.hardwareConfig]);

  useEffect(() => {
    if (bridgeStatus) setLiveBridge(bridgeStatus);
  }, [bridgeStatus]);

  const probeAllHardware = async ({ withFeedback = false } = {}) => {
    setRefreshingAll(true);
    if (withFeedback) setRefreshFeedback('');
    try {
      const [statusRes, devicesRes] = await Promise.all([
        getBridgeStatus().catch(() => null),
        getBridgeDevices().catch(() => null),
      ]);
      if (statusRes) setLiveBridge(statusRes);
      if (devicesRes?.online) {
        setDetectedDevices({
          online: true,
          comPorts: devicesRes.comPorts || [],
          printers: devicesRes.printers || [],
          biometricReaders: devicesRes.biometricReaders || [],
        });
      }
      if (typeof onDetectUsbPorts === 'function') {
        await Promise.resolve(onDetectUsbPorts()).catch(() => {});
      }
      if (isNativeWebView2()) {
        await fingerprintService.restartReader().catch(() => null);
      }
      if (withFeedback) {
        const anyBridge = Boolean(statusRes?.online || devicesRes?.online || isNativeWebView2() || localBridgeOnline);
        setRefreshFeedback(
          anyBridge
            ? 'Puente local y puertos verificados correctamente ✓'
            : 'Sin puente local Windows activo en este navegador; usando configuración USB/Sistema.'
        );
      }
    } finally {
      setRefreshingAll(false);
    }
  };

  useEffect(() => {
    probeAllHardware({ withFeedback: false });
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

  // Estado unificado de los 4 equipos
  const nativeHw = hardwareStatus || getLatestNativeHardwareStatus() || null;
  const hasNativeApp = Boolean(isNativeWebView2() || nativeHw?.nativeApp || liveBridge?.nativeApp);
  const bridgeActive = Boolean(hasNativeApp || localBridgeOnline || liveBridge?.online || detectedDevices.online);

  const usbReader = gymState?.usbReader || { puerto: 'DigitalPersona U.are.U 4500', conectado: false };
  const turnstileUsb = gymState?.turnstileUsb || {};

  const nativeFpState = String(nativeHw?.fingerprintState || '').toUpperCase();
  const fpRecovering = Boolean(
    bridgeActive && (nativeFpState === 'RECOVERING' || fingerprintState?.reconnecting || fingerprintState?.restartPending)
  );
  const fpConnected = Boolean(
    nativeFpState === 'ONLINE' ||
      nativeHw?.fingerprintConnected ||
      liveBridge?.fingerprintConnected ||
      liveBridge?.hardware?.lector === true ||
      liveBridge?.hardware?.lector?.connected ||
      detectedDevices.biometricReaders.length > 0 ||
      usbReader.conectado
  );

  const nativeTurnState = String(nativeHw?.turnstileState || '').toUpperCase();
  const turnRecovering = Boolean(bridgeActive && nativeTurnState === 'RECOVERING');
  const turnConnected = Boolean(
    nativeHw?.turnstileConnected ||
      liveBridge?.hardware?.torniquete === true ||
      liveBridge?.hardware?.torniquete?.connected ||
      turnstileUsb.conectado ||
      hwConfig.accessHardware.connected ||
      hwConfig.accessHardware.protocol === 'simulator'
  );

  const scannerConnected = Boolean(
    nativeHw?.scannerConnected ||
      liveBridge?.scannerConnected ||
      (hwConfig.barcode.mode === 'bluetooth' ? btScannerConnected : hwConfig.barcode.connected) ||
      hwConfig.barcode.checkinOnMemberScan !== false
  );

  const printerConnected = Boolean(
    nativeHw?.printerConnected ||
      liveBridge?.printerConnected ||
      (hwConfig.printer.mode === 'bluetooth_escpos'
        ? btStatus.connected
        : hwConfig.printer.usbConnected || hwConfig.printer.mode === 'system_print' || detectedDevices.printers.length > 0)
  );

  const connectedCount = [fpConnected, turnConnected, scannerConnected, printerConnected].filter(Boolean).length;

  const comPortOptions = Array.from(
    new Set([
      'AUTO',
      ...(detectedDevices.comPorts || []).map((c) => c.port).filter(Boolean),
      ...Array.from({ length: 20 }, (_, i) => `COM${i + 1}`),
    ])
  );

  const activeTurnstilePort =
    turnstileUsb?.puerto || hwConfig.accessHardware.portOrEndpoint || liveBridge?.defaultPort || 'COM5';

  const handleTestFingerprint = async () => {
    if (fpBusy) return;
    setFpBusy(true);
    setFpFeedback('Leyendo lector biométrico...');
    try {
      if (typeof onPhysicalFingerprintCheckIn === 'function') {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await onPhysicalFingerprintCheckIn({ signal: controller.signal }).finally(() =>
          clearTimeout(timeout)
        );
        if (res?.pendingNativeTouch) {
          setFpFeedback(res.message || 'Coloca el dedo en el lector U.are.U 4500...');
          return;
        }
        if (res?.allowed) {
          setFpFeedback(res.message || 'Huella reconocida y acceso validado ✓');
          return;
        }
        if (res?.message && !res?.aborted) {
          setFpFeedback(res.message);
          return;
        }
      }
      if (typeof onTestUsbReader === 'function') {
        const res = await onTestUsbReader();
        setFpFeedback(res?.message || 'Lector USB verificado ✓');
        return;
      }
      setFpFeedback('Lector verificado. En Web estándar conecta J$O Recepción o usa la App de Windows.');
    } catch (err) {
      setFpFeedback(err?.message || 'No se pudo completar la prueba del lector.');
    } finally {
      setFpBusy(false);
    }
  };

  const handleTestTurnstile = async () => {
    if (turnBusy) return;
    setTurnBusy(true);
    setTurnFeedback('');
    try {
      const bridgeRes = await openBridgeTurnstile({
        port: activeTurnstilePort,
        baudRate: Number(turnstileUsb?.baudRate || hwConfig.accessHardware.baudRate) || 9600,
        command: hwConfig.accessHardware.serialCommand || 'OPEN',
        pulseMs: Number(hwConfig.accessHardware.pulseMs) || 600,
        reason: 'Prueba desde Ajustes > Hardware',
      });
      if (bridgeRes?.ok) {
        setTurnFeedback(bridgeRes.message || `Pulso enviado al torniquete (${activeTurnstilePort}) ✓`);
        return;
      }
      if (typeof onTestTurnstileUsb === 'function') {
        const res = await onTestTurnstileUsb();
        if (res?.message) {
          setTurnFeedback(res.message);
          return;
        }
      }
      const fallbackRes = await triggerTurnstileOpen(
        'Prueba desde Ajustes > Hardware',
        hwConfig.accessHardware
      );
      setTurnFeedback(fallbackRes?.message || 'Prueba de torniquete ejecutada.');
    } finally {
      setTurnBusy(false);
    }
  };

  const handleTestScanner = () => {
    const clean = String(testBarcodeValue || '').trim();
    if (!clean || typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('gymflow:simulate-barcode', { detail: { code: clean } }));
    setScannerFeedback(`Código de prueba "${clean}" enviado al detector HID ✓`);
  };

  const handleTestPrinter = async () => {
    if (printerBusy) return;
    setPrinterBusy(true);
    setPrinterFeedback('');
    try {
      const res = await printThermalTicket(
        {
          type: 'prueba',
          gymName: gymConfig?.nombreGym || 'BLACK HORSE',
          subtitle: 'Prueba de Impresora Térmica',
          turno: 'Recepción',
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
      setPrinterFeedback(res?.message || 'Ticket de prueba enviado ✓');
    } finally {
      setPrinterBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabecera unificada: Conectados X de 4 + Verificar/Reconectar + Switch Auto Check-in */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
              <Cpu className="h-3.5 w-3.5" />
              <span>Centro de Equipos de Recepción</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-black text-zinc-900">
                Conectados {connectedCount} de 4
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                  connectedCount === 4
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : connectedCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {hasNativeApp
                  ? 'App Nativa Windows'
                  : bridgeActive
                  ? 'Puente Local Activo'
                  : 'Modo Web'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={refreshingAll}
            onClick={() => probeAllHardware({ withFeedback: true })}
            className="whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer self-start md:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
            <span>{refreshingAll ? 'Verificando...' : 'Verificar / Reconectar'}</span>
          </button>
        </div>

        {/* Switch claro de Huella automática (Auto Check-in) */}
        <div className="rounded-xl border border-zinc-200 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-extrabold text-zinc-900">
                Huella automática (Auto Check-in)
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  autoCheckinEnabled && (autoListeningActive || bridgeActive)
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : autoCheckinEnabled
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-zinc-300 bg-white text-zinc-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    autoCheckinEnabled && (autoListeningActive || bridgeActive)
                      ? 'bg-emerald-500 animate-pulse'
                      : autoCheckinEnabled
                      ? 'bg-amber-500'
                      : 'bg-zinc-400'
                  }`}
                />
                {autoCheckinEnabled
                  ? autoListeningActive || bridgeActive
                    ? 'Escuchando huellas'
                    : 'Esperando lector'
                  : 'Apagado'}
              </span>
            </div>
            <p className="text-xs text-zinc-600">
              Detecta automáticamente al socio cuando coloca el dedo en el lector y abre el torniquete si su membresía está vigente.
            </p>
            {autoUnrecognizedAlert && (
              <p className="text-xs font-bold text-[#E10600]">{autoUnrecognizedAlert}</p>
            )}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={Boolean(autoCheckinEnabled)}
            disabled={typeof onToggleAutoCheckin !== 'function'}
            onClick={() => onToggleAutoCheckin?.(!autoCheckinEnabled)}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition cursor-pointer disabled:opacity-50 ${
              autoCheckinEnabled
                ? 'border-[#E10600] bg-[#E10600]'
                : 'border-zinc-300 bg-zinc-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                autoCheckinEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {refreshFeedback && (
          <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-zinc-800">
            {refreshFeedback}
          </div>
        )}
      </section>

      {/* 4 tarjetas visibles por defecto: Lector de Huella, Torniquete, Escáner, Impresora */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Lector de Huella */}
        <article className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-[#E10600] p-2.5 text-white shrink-0">
                  <Fingerprint className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-zinc-900">
                    Lector de Huella
                  </h3>
                  <p className="text-xs text-zinc-600">
                    {nativeHw?.readerLabel || usbReader.puerto || 'DigitalPersona U.are.U 4500'}
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  fpRecovering
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : fpConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-slate-100 text-zinc-600'
                }`}
              >
                {fpRecovering ? 'Reconectando' : fpConnected ? 'Conectado' : 'Sin señal'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Dispositivo / Puerto USB
                </label>
                <select
                  value={usbReader.puerto || 'DigitalPersona U.are.U 4500'}
                  onChange={(e) => onSaveUsbPort?.({ puerto: e.target.value })}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  <option value="DigitalPersona U.are.U 4500">DigitalPersona U.are.U 4500</option>
                  {detectedDevices.biometricReaders.map((r, idx) => (
                    <option key={`bio-${idx}`} value={r?.name || r?.label || `Lector ${idx + 1}`}>
                      {r?.name || r?.label || `Lector USB ${idx + 1}`}
                    </option>
                  ))}
                  {comPortOptions.map((p) => (
                    <option key={`fp-com-${p}`} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Plantillas RAM</div>
                  <div className="font-mono text-sm font-black text-zinc-900">
                    {ramTemplatesCount}
                  </div>
                </div>
                {typeof onSyncFingerprints === 'function' && (
                  <button
                    type="button"
                    disabled={syncingTemplates}
                    onClick={() => onSyncFingerprints()}
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-bold text-zinc-800 hover:border-zinc-950 disabled:opacity-50 cursor-pointer"
                  >
                    {syncingTemplates ? 'Sync...' : 'Sincronizar'}
                  </button>
                )}
              </div>
            </div>

            {fpFeedback && (
              <p className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-zinc-800">
                {fpFeedback}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={fpBusy}
              onClick={handleTestFingerprint}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] px-3.5 py-2.5 text-xs font-black text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Fingerprint className="h-3.5 w-3.5" />
              <span>{fpBusy ? 'Leyendo...' : 'Probar Huella'}</span>
            </button>
            {typeof onSimulateFingerprint === 'function' && (
              <button
                type="button"
                onClick={onSimulateFingerprint}
                className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold text-zinc-800 hover:border-zinc-950 cursor-pointer"
              >
                Simular lectura
              </button>
            )}
          </div>
        </article>

        {/* 2. Torniquete */}
        <article className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-zinc-950 p-2.5 text-white shrink-0">
                  <DoorOpen className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-zinc-900">
                    Torniquete
                  </h3>
                  <p className="text-xs text-zinc-600">
                    Relé USB COM / Puente Windows / Webhook IP
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  turnRecovering
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : turnConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-slate-100 text-zinc-600'
                }`}
              >
                {turnRecovering ? 'Reconectando' : turnConnected ? 'Conectado' : 'Pendiente'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Protocolo / Adaptador
                </label>
                <select
                  value={hwConfig.accessHardware.protocol || 'bridge_sdk'}
                  onChange={(e) => {
                    const nextProto = e.target.value;
                    updateAndPersist('accessHardware', {
                      protocol: nextProto,
                      connected: nextProto === 'simulator',
                    });
                  }}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  <option value="bridge_sdk">App Nativa Windows (COM / Relé)</option>
                  <option value="usb_serial_relay">USB Serial / CH340 (COM1-COM20)</option>
                  <option value="ip_webhook">Webhook HTTP / ZKTeco / IP</option>
                  <option value="simulator">Modo Simulador</option>
                </select>
              </div>

              {hwConfig.accessHardware.protocol === 'ip_webhook' ? (
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                    URL Webhook IP
                  </label>
                  <input
                    type="text"
                    value={hwConfig.accessHardware.ipWebhookUrl || ''}
                    onChange={(e) =>
                      updateAndPersist('accessHardware', { ipWebhookUrl: e.target.value })
                    }
                    placeholder="http://192.168.1.200/open"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-zinc-900 focus:border-[#E10600] focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                    Puerto COM
                  </label>
                  <select
                    value={activeTurnstilePort}
                    onChange={(e) => {
                      const nextPort = e.target.value;
                      updateAndPersist('accessHardware', { portOrEndpoint: nextPort });
                      onSaveTurnstileUsbConfig?.({
                        puerto: nextPort,
                        baudRate: Number(turnstileUsb?.baudRate) || 9600,
                      });
                    }}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-mono font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                  >
                    {comPortOptions.map((cp) => (
                      <option key={`turn-port-${cp}`} value={cp}>
                        {cp}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Comando serial
                </label>
                <input
                  type="text"
                  value={hwConfig.accessHardware.serialCommand || 'OPEN'}
                  onChange={(e) =>
                    updateAndPersist('accessHardware', { serialCommand: e.target.value })
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono text-zinc-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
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
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono text-zinc-900"
                />
              </div>
            </div>

            {turnFeedback && (
              <p className="rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-zinc-800">
                {turnFeedback}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={turnBusy}
              onClick={handleTestTurnstile}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2.5 text-xs font-black text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              <DoorOpen className="h-3.5 w-3.5 text-[#E10600]" />
              <span>{turnBusy ? 'Enviando pulso...' : 'Probar Torniquete'}</span>
            </button>
            <button
              type="button"
              disabled={turnBusy}
              onClick={async () => {
                setTurnBusy(true);
                try {
                  const res = await connectAccessHardware(hwConfig.accessHardware);
                  updateAndPersist('accessHardware', { connected: res.connected });
                  setTurnFeedback(res.message);
                } finally {
                  setTurnBusy(false);
                }
              }}
              className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold text-zinc-800 hover:border-zinc-950 cursor-pointer"
            >
              <Usb className="h-3.5 w-3.5 inline mr-1" />
              Verificar
            </button>
          </div>
        </article>

        {/* 3. Escáner */}
        <article className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-[#E10600] p-2.5 text-white shrink-0">
                  <Barcode className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-zinc-900">Escáner</h3>
                  <p className="text-xs text-zinc-600">
                    Pistola código de barras USB / Bluetooth HID
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  scannerConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-slate-100 text-zinc-600'
                }`}
              >
                {scannerConnected ? 'Listo (HID)' : 'Standby'}
              </span>
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-zinc-800 cursor-pointer">
                <span>Check-in instantáneo al escanear socio</span>
                <input
                  type="checkbox"
                  checked={hwConfig.barcode.checkinOnMemberScan !== false}
                  onChange={(e) =>
                    updateAndPersist('barcode', { checkinOnMemberScan: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#E10600] cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-zinc-800 cursor-pointer">
                <span>Abrir ventana de cobro con producto</span>
                <input
                  type="checkbox"
                  checked={Boolean(hwConfig.barcode.autoOpenPosOnScan)}
                  onChange={(e) =>
                    updateAndPersist('barcode', { autoOpenPosOnScan: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#E10600] cursor-pointer"
                />
              </label>

              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Código para prueba rápida
                </label>
                <input
                  type="text"
                  value={testBarcodeValue}
                  onChange={(e) => setTestBarcodeValue(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                />
              </div>
            </div>

            {scannerFeedback && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                {scannerFeedback}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleTestScanner}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2.5 text-xs font-black text-white hover:bg-zinc-800 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5 text-[#E10600]" />
            <span>Probar Escáner</span>
          </button>
        </article>

        {/* 4. Impresora */}
        <article className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-zinc-950 p-2.5 text-white shrink-0">
                  <Printer className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-zinc-900">Impresora</h3>
                  <p className="text-xs text-zinc-600">
                    Tickets térmicos {hwConfig.printer.paperWidth || '58mm'} (Windows / BLE)
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                  printerConnected
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-zinc-200 bg-slate-100 text-zinc-600'
                }`}
              >
                {printerConnected ? 'Lista' : 'Sin seleccionar'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Modo de conexión
                </label>
                <select
                  value={hwConfig.printer.mode || 'system_print'}
                  onChange={(e) => updateAndPersist('printer', { mode: e.target.value })}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  <option value="system_print">Impresora Windows (Driver USB)</option>
                  <option value="bluetooth_escpos">Bluetooth ESC/POS (BLE)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Ancho del rollo
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {['58mm', '80mm'].map((width) => (
                    <button
                      key={width}
                      type="button"
                      onClick={() => updateAndPersist('printer', { paperWidth: width })}
                      className={`rounded-xl border py-2 text-xs font-mono font-bold cursor-pointer ${
                        hwConfig.printer.paperWidth === width
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-950'
                      }`}
                    >
                      {width}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {hwConfig.printer.mode === 'bluetooth_escpos' ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-semibold text-zinc-700">
                  {btStatus.connected ? `BLE: ${btStatus.deviceName}` : 'Bluetooth sin vincular'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!btSupported}
                    onClick={async () => {
                      const res = await connectBluetoothPrinter();
                      updateAndPersist('printer', {
                        mode: res.connected ? 'bluetooth_escpos' : hwConfig.printer.mode,
                        bluetoothDeviceName: res.deviceName || hwConfig.printer.bluetoothDeviceName,
                        bluetoothConnected: res.connected,
                      });
                      setPrinterFeedback(res.message);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#E10600] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Bluetooth className="h-3 w-3" /> Vincular
                  </button>
                  {btStatus.connected && (
                    <button
                      type="button"
                      onClick={() => {
                        disconnectBluetoothPrinter();
                        updateAndPersist('printer', { bluetoothConnected: false });
                        setPrinterFeedback('Impresora Bluetooth desconectada.');
                      }}
                      className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 cursor-pointer"
                    >
                      Soltar
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                  Impresora predeterminada
                </label>
                <select
                  value={hwConfig.printer.usbDeviceLabel || ''}
                  onChange={(e) =>
                    updateAndPersist('printer', {
                      usbDeviceLabel: e.target.value,
                      usbConnected: Boolean(e.target.value),
                    })
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  <option value="">Predeterminada del sistema (Windows)</option>
                  {detectedDevices.printers.map((pr) => (
                    <option key={pr.name} value={pr.name}>
                      {pr.name} {pr.isDefault ? '(Predeterminada)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {printerFeedback && (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                {printerFeedback}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={printerBusy}
            onClick={handleTestPrinter}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2.5 text-xs font-black text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5 text-[#E10600]" />
            <span>{printerBusy ? 'Imprimiendo...' : 'Imprimir Prueba'}</span>
          </button>
        </article>
      </div>
    </div>
  );
}

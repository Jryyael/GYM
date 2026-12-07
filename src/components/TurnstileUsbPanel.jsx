import React, { useEffect, useState } from 'react';
import { CheckCircle2, DoorOpen, RefreshCw, Save, Usb, XCircle } from 'lucide-react';
import { getBridgeDevices } from '../services/hardwareBridge';

const TURNSTILE_PORT_PRESETS = [
  'AUTO',
  ...Array.from({ length: 20 }, (_, idx) => `COM${idx + 1}`),
  '/dev/ttyUSB0',
];

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200];

export default function TurnstileUsbPanel({
  turnstileUsb,
  theme,
  onDetectPorts,
  onSaveConfig,
  onTestTurnstile,
  compact = false,
}) {
  const savedPort = turnstileUsb?.puerto || 'COM5';
  const savedBaud = Number(turnstileUsb?.baudRate) || 9600;
  const savedSeconds = Number(turnstileUsb?.ventanaSegundos) || 5;
  const savedCommand = turnstileUsb?.comandoSerial || 'OPEN';
  const savedWebhook = turnstileUsb?.webhookUrl || 'http://localhost:5000/open-turnstile';

  const [portInput, setPortInput] = useState(savedPort);
  const [baudInput, setBaudInput] = useState(savedBaud);
  const [secondsInput, setSecondsInput] = useState(savedSeconds);
  const [commandInput, setCommandInput] = useState(savedCommand);
  const [webhookInput, setWebhookInput] = useState(savedWebhook);
  const [realPorts, setRealPorts] = useState([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [lastResult, setLastResult] = useState(() => turnstileUsb || null);

  useEffect(() => {
    setPortInput(turnstileUsb?.puerto || 'COM5');
    setBaudInput(Number(turnstileUsb?.baudRate) || 9600);
    setSecondsInput(Number(turnstileUsb?.ventanaSegundos) || 5);
    setCommandInput(turnstileUsb?.comandoSerial || 'OPEN');
    setWebhookInput(turnstileUsb?.webhookUrl || 'http://localhost:5000/open-turnstile');
    if (turnstileUsb) setLastResult(turnstileUsb);
  }, [turnstileUsb]);

  useEffect(() => {
    getBridgeDevices()
      .then((res) => {
        if (res?.online && Array.isArray(res.comPorts) && res.comPorts.length > 0) {
          setRealPorts(res.comPorts);
        }
      })
      .catch(() => {});
  }, []);

  const effectiveSeconds = Math.min(30, Math.max(1, Math.round(Number(secondsInput) || 5)));
  const effectiveBaud = Math.max(300, Math.round(Number(baudInput) || 9600));
  const presetValue = TURNSTILE_PORT_PRESETS.includes(portInput) ? portInput : 'MANUAL';

  const statusObj = lastResult || turnstileUsb || { puerto: savedPort, conectado: false, estado: 'sin_probar' };
  const isConnected = statusObj.estado === 'conectado' && statusObj.conectado === true;
  const isError = statusObj.estado === 'sin_respuesta';

  const statusBadgeText = isConnected
    ? `Torniquete: ${statusObj.puerto || savedPort} ✓`
    : isError
    ? 'Sin respuesta / Error COM'
    : 'Sin probar';

  const handleDetect = async () => {
    if (isDetecting) return;
    setIsDetecting(true);
    try {
      const [parentList, bridgeDevs] = await Promise.all([
        Promise.resolve(onDetectPorts?.()).catch(() => []),
        getBridgeDevices().catch(() => null),
      ]);
      const combined = [
        ...(Array.isArray(bridgeDevs?.comPorts) ? bridgeDevs.comPorts : []),
        ...(Array.isArray(parentList) ? parentList : []),
      ];
      const byPort = new Map();
      combined.forEach((item) => {
        const key = String(item?.path || item?.port || '').toUpperCase();
        if (key && !byPort.has(key)) byPort.set(key, item);
      });
      setRealPorts(Array.from(byPort.values()));
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await onSaveConfig?.({
        puerto: portInput,
        baudRate: effectiveBaud,
        ventanaSegundos: effectiveSeconds,
        comandoSerial: String(commandInput || 'OPEN').trim() || 'OPEN',
        webhookUrl: String(webhookInput || '').trim(),
      });
      if (res) setLastResult(res);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (isTesting) return;
    setIsTesting(true);
    try {
      const res = await onTestTurnstile?.({
        puerto: portInput,
        baudRate: effectiveBaud,
        ventanaSegundos: effectiveSeconds,
        comandoSerial: String(commandInput || 'OPEN').trim() || 'OPEN',
        webhookUrl: String(webhookInput || '').trim(),
      });
      if (res) setLastResult(res);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-neutral-950 flex items-center gap-2">
            <Usb className="h-5 w-5" /> Conexión USB de Acceso (Relevador / Controlador)
          </h3>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            Conexión serial real (`serialport`): abre el puerto COM, envía &ldquo;1 / OPEN&rdquo; y
            pulso DTR/RTS durante el tiempo configurado.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
            isConnected
              ? 'border-neutral-950 bg-neutral-950 text-white'
              : isError
              ? 'border-neutral-950 border-dashed bg-neutral-100 text-neutral-950'
              : 'border-neutral-300 bg-white text-neutral-700'
          }`}
        >
          {isConnected ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <XCircle className="h-3.5 w-3.5" />
          )}
          {statusBadgeText}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Selector de puerto
          </label>
          <select
            value={presetValue}
            onChange={(e) => {
              if (e.target.value !== 'MANUAL') {
                setPortInput(e.target.value);
              }
            }}
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-semibold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          >
            <option value="AUTO">AUTO (1er COM real)</option>
            {Array.from({ length: 20 }, (_, idx) => `COM${idx + 1}`).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="/dev/ttyUSB0">/dev/ttyUSB0</option>
            <option value="MANUAL">Entrada manual...</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Puerto COM / USB
          </label>
          <input
            type="text"
            value={portInput}
            onChange={(e) => setPortInput(e.target.value)}
            placeholder="Ej. COM4, COM17"
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Velocidad (baudios)
          </label>
          <select
            value={effectiveBaud}
            onChange={(e) => setBaudInput(Number(e.target.value))}
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          >
            {BAUD_RATES.map((b) => (
              <option key={b} value={b}>
                {b} baud
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Tiempo apertura (seg)
          </label>
          <input
            type="number"
            min={1}
            max={30}
            value={secondsInput}
            onChange={(e) => setSecondsInput(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Comando serial personalizable (OPEN / 1 / pulso relé)
          </label>
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder="Ej. OPEN, 1 o RELAY_HEX"
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Webhook HTTP local / IP (Arduino, ZKTeco, AccessPRO)
          </label>
          <input
            type="text"
            value={webhookInput}
            onChange={(e) => setWebhookInput(e.target.value)}
            placeholder="http://localhost:5000/open-turnstile"
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-mono text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />
        </div>
      </div>

      {/* Real Windows/OS detected serial ports list */}
      {realPorts.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-neutral-600">
            Puertos físicos reales detectados (`SerialPort.list()`):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {realPorts.map((p) => {
              const pName = p.path || p.port;
              const selected = portInput.toUpperCase() === String(pName).toUpperCase();
              return (
                <button
                  key={pName}
                  type="button"
                  onClick={() => setPortInput(pName)}
                  style={selected ? theme?.buttonStyle : undefined}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-mono font-bold cursor-pointer ${
                    selected
                      ? 'border-transparent'
                      : 'border-neutral-950 bg-neutral-100 text-neutral-950 hover:bg-neutral-200'
                  }`}
                >
                  {p.label || pName}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        {onDetectPorts && (
          <button
            type="button"
            disabled={isDetecting}
            onClick={handleDetect}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isDetecting ? 'animate-spin' : ''}`} />
            {isDetecting ? 'Leyendo COM...' : 'Detectar puertos reales'}
          </button>
        )}

        <button
          type="button"
          disabled={isSaving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-950 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {isSaving ? 'Guardando...' : 'Guardar configuración'}
        </button>

        <button
          type="button"
          disabled={isTesting}
          onClick={handleTest}
          style={theme?.buttonStyle}
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
        >
          <DoorOpen className="h-4 w-4" />
          {isTesting ? 'Enviando pulso...' : 'Probar apertura (Pulso 600ms)'}
        </button>
      </div>

      {lastResult?.mensaje && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium ${
            isError
              ? 'border-neutral-950 border-dashed bg-neutral-100 text-neutral-950'
              : 'border-neutral-200 bg-neutral-50 text-neutral-900'
          }`}
        >
          <strong>{isConnected ? 'Hardware OK — ' : isError ? 'Error del sistema — ' : ''}</strong>
          {lastResult.mensaje}
        </div>
      )}
    </section>
  );
}

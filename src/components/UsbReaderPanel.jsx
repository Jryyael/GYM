import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Usb, XCircle } from 'lucide-react';
import { DEFAULT_USB_PORTS } from '../services/gymApi';
import { isNativeWebView2 } from '../services/hardwareBridge';

const PORT_PRESETS = ['AUTO', 'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', '/dev/ttyUSB0'];

export default function UsbReaderPanel({
  usbReader,
  theme,
  onDetectPorts,
  onSavePort,
  onTestReader,
  compact = false,
}) {
  const nativeWindowsActive = isNativeWebView2();
  const savedPort = usbReader?.puerto || 'DigitalPersona U.are.U 4500';
  const [portInput, setPortInput] = useState(savedPort);
  const [detectedPorts, setDetectedPorts] = useState(() => DEFAULT_USB_PORTS);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [lastResult, setLastResult] = useState(() =>
    usbReader
      ? {
          conectado: Boolean(usbReader.conectado),
          estado: usbReader.estado || 'sin_probar',
          puerto: usbReader.puerto || 'DigitalPersona U.are.U 4500',
          mensaje: usbReader.mensaje || '',
        }
      : null
  );

  useEffect(() => {
    setPortInput(usbReader?.puerto || 'DigitalPersona U.are.U 4500');
    if (usbReader) {
      setLastResult({
        conectado: Boolean(usbReader.conectado),
        estado: usbReader.estado || 'sin_probar',
        puerto: usbReader.puerto || 'DigitalPersona U.are.U 4500',
        mensaje: usbReader.mensaje || '',
      });
    }
  }, [usbReader]);

  const handleDetect = async () => {
    if (isDetecting) return;
    setIsDetecting(true);
    try {
      const list = (await onDetectPorts?.()) || DEFAULT_USB_PORTS;
      setDetectedPorts(Array.isArray(list) && list.length > 0 ? list : DEFAULT_USB_PORTS);
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const res = await onSavePort?.(portInput);
      if (res) {
        setLastResult(res);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (isTesting) return;
    setIsTesting(true);
    try {
      const res = await onTestReader?.(portInput);
      if (res) {
        setLastResult(res);
      }
    } finally {
      setIsTesting(false);
    }
  };

  const isConnected = nativeWindowsActive || Boolean(lastResult?.conectado);
  const presetValue = PORT_PRESETS.includes(portInput) ? portInput : 'MANUAL';

  return (
    <section
      className={`rounded-2xl border border-neutral-200 bg-white ${
        compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-neutral-950 flex items-center gap-2">
            <Usb className="h-5 w-5" /> Lector DigitalPersona U.are.U 4500 (USB HID)
          </h3>
          <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
            El lector U.are.U 4500 opera de forma nativa por USB HID / DPFP SDK (sin puerto COM; COM5 es únicamente para el torniquete).
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
            isConnected
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-neutral-400 bg-neutral-100 text-neutral-900'
          }`}
        >
          {isConnected ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{' '}
              {nativeWindowsActive ? 'Conectado (Nativo U.are.U 4500)' : `Conectado (${lastResult?.puerto || savedPort})`}
            </>
          ) : (
            <>
              <XCircle className="h-3.5 w-3.5" /> Sin respuesta
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Selector rápido de puerto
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
            <option value="AUTO">AUTO (Recomendado)</option>
            <option value="COM1">COM1</option>
            <option value="COM2">COM2</option>
            <option value="COM3">COM3</option>
            <option value="COM4">COM4</option>
            <option value="COM5">COM5</option>
            <option value="COM6">COM6</option>
            <option value="/dev/ttyUSB0">/dev/ttyUSB0 (Linux)</option>
            <option value="MANUAL">Entrada manual...</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1.5">
            Puerto USB / COM (manual o detectado)
          </label>
          <input
            type="text"
            value={portInput}
            onChange={(e) => setPortInput(e.target.value)}
            placeholder="Ej. COM3, COM7 o /dev/ttyUSB0"
            className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-mono font-bold text-neutral-950 focus:border-neutral-950 focus:outline-none"
          />
        </div>
      </div>

      {/* Detected ports quick chips */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-neutral-500">Puertos disponibles:</div>
        <div className="flex flex-wrap gap-1.5">
          {detectedPorts.map((item) => {
            const p = item.port || item;
            const selected = portInput.toUpperCase() === String(p).toUpperCase();
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPortInput(p)}
                style={selected ? theme?.buttonStyle : undefined}
                className={`rounded-lg border px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer ${
                  selected
                    ? 'border-transparent'
                    : item.hardwareDetected
                    ? 'border-neutral-950 bg-neutral-100 text-neutral-950 hover:bg-neutral-200'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-500'
                }`}
              >
                {p}
                {item.hardwareDetected ? ' · OK' : ''}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={isDetecting}
          onClick={handleDetect}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-neutral-900 hover:border-neutral-950 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${isDetecting ? 'animate-spin' : ''}`} />
          {isDetecting ? 'Detectando...' : 'Detectar puertos disponibles'}
        </button>

        <button
          type="button"
          disabled={isSaving}
          onClick={handleSave}
          className="rounded-xl border border-neutral-950 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-neutral-950 hover:bg-neutral-950 hover:text-white disabled:opacity-50 transition cursor-pointer"
        >
          {isSaving ? 'Guardando...' : 'Guardar puerto'}
        </button>

        <button
          type="button"
          disabled={isTesting}
          onClick={handleTest}
          style={theme?.buttonStyle}
          className="rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
        >
          {isTesting ? 'Probando lector...' : 'Probar lector'}
        </button>
      </div>

      {lastResult?.mensaje && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium ${
            isConnected
              ? 'border-neutral-200 bg-neutral-50 text-neutral-900'
              : 'border-neutral-950 border-dashed bg-neutral-100 text-neutral-950'
          }`}
        >
          <strong>{isConnected ? 'Estado: Conectado — ' : 'Estado: Sin respuesta — '}</strong>
          {lastResult.mensaje}
        </div>
      )}
    </section>
  );
}

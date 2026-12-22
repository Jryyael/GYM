import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';
import SafeImage from './SafeImage';

function compressImageFile(file, maxSize = 240, autoSquareFit = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const mime = String(file?.type || '').toLowerCase();
      const nameLower = String(file?.name || '').toLowerCase();
      if (mime === 'image/svg+xml' || nameLower.endsWith('.svg')) {
        resolve(String(reader.result || ''));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no soportado.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const drawW = Math.max(1, Math.round(img.width * scale));
        const drawH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        if (autoSquareFit) {
          const box = Math.max(drawW, drawH);
          canvas.width = box;
          canvas.height = box;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, box, box);
          ctx.drawImage(img, Math.round((box - drawW) / 2), Math.round((box - drawH) / 2), drawW, drawH);
        } else {
          canvas.width = drawW;
          canvas.height = drawH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, drawW, drawH);
        }
        const outMime =
          mime === 'image/png' || mime === 'image/webp' || nameLower.endsWith('.png') || autoSquareFit
            ? 'image/png'
            : 'image/jpeg';
        resolve(outMime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function ImagePickerField({
  label = 'Foto / Imagen (opcional)',
  value,
  onChange,
  fallbackLabel = '',
  maxSize = 240,
  enableCamera = false,
  autoSquareFit = false,
}) {
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [cameraLoading, setCameraLoading] = useState(false);

  const stopCameraStream = () => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    } catch {
      // ignore stream cleanup errors
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const startCamera = async (deviceId = '') => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setError('Este navegador o equipo no permite acceso a cámara web (getUserMedia).');
      return;
    }
    setError('');
    setCameraLoading(true);
    stopCameraStream();
    try {
      const videoConstraint = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } };
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      try {
        const devs = await navigator.mediaDevices.enumerateDevices?.();
        const videoInputs = (devs || []).filter((d) => d.kind === 'videoinput');
        setCameras(videoInputs);
        if (!deviceId && videoInputs[0]?.deviceId) {
          setSelectedDeviceId(videoInputs[0].deviceId);
        }
      } catch {
        // ignore enumerateDevices permission quirks
      }
    } catch (err) {
      stopCameraStream();
      setCameraOpen(false);
      setError(
        err?.message
          ? `No se pudo abrir la cámara web: ${err.message}`
          : 'No se pudo acceder a la cámara web. Verifica permisos o usa Subir archivo.'
      );
    } finally {
      setCameraLoading(false);
    }
  };

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen]);

  const handleCapturePhoto = () => {
    try {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) {
        setError('La cámara aún está iniciando. Intenta capturar en un segundo.');
        return;
      }
      const scale = Math.min(1, maxSize / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.max(1, Math.round(video.videoWidth * scale));
      const h = Math.max(1, Math.round(video.videoHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      onChange(dataUrl);
      stopCameraStream();
      setCameraOpen(false);
    } catch (err) {
      setError(err?.message || 'No se pudo capturar la foto.');
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 10 * 1024 * 1024) {
      setError('La imagen supera el límite de 10 MB. Elige un archivo más ligero.');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageFile(file, maxSize, autoSquareFit);
      onChange(dataUrl);
    } catch (err) {
      setError(err?.message || 'Error al cargar imagen.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-zinc-700">{label}</label>
      <div className="flex items-center gap-3">
        <SafeImage
          src={value}
          fallbackLabel={fallbackLabel}
          className="h-12 w-12 rounded-xl"
        />

        <div className="flex-1 space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={value?.startsWith('data:') ? '' : value || ''}
              onChange={(e) => onChange(e.target.value)}
              placeholder={
                value?.startsWith('data:')
                  ? 'Foto capturada / subida localmente'
                  : 'Pega URL opcional o elige opción...'
              }
              className="flex-1 min-w-[140px] rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
            />
            {enableCamera && (
              <button
                type="button"
                disabled={cameraLoading}
                onClick={() => {
                  if (cameraOpen) {
                    stopCameraStream();
                    setCameraOpen(false);
                  } else {
                    startCamera(selectedDeviceId);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-900 hover:border-zinc-500 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Camera className="h-3.5 w-3.5 text-[#E10600]" />
                {cameraOpen ? 'Cerrar Cámara' : 'Tomar Foto con Cámara Web'}
              </button>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:border-zinc-500 cursor-pointer shrink-0"
            >
              <Upload className="h-3.5 w-3.5 text-[#E10600]" />
              Subir Archivo
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                title="Quitar imagen"
                className="rounded-xl border border-zinc-200 bg-white p-1.5 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {error && <p className="text-[11px] font-semibold text-[#E10600]">{error}</p>}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/*"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {enableCamera && cameraOpen && (
        <div className="rounded-xl border border-neutral-300 bg-neutral-950 text-white p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Vista previa de Cámara Web
            </span>
            {cameras.length > 1 && (
              <div className="flex items-center gap-1.5">
                <RefreshCw className="h-3 w-3 text-neutral-400" />
                <select
                  value={selectedDeviceId}
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    startCamera(e.target.value);
                  }}
                  className="rounded-lg border border-white/20 bg-neutral-900 px-2 py-1 text-[11px] text-white"
                >
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                      {cam.label || `Cámara ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-lg bg-black aspect-video max-h-56 flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                setCameraOpen(false);
              }}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-neutral-200 hover:bg-white/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCapturePhoto}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-neutral-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              Capturar Foto
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

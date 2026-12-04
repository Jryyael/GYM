import { Router } from 'express';
import { store } from '../db/store.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { checkIdempotency, saveIdempotency } from '../utils/idempotency.js';
import { enrichMember } from '../utils/memberUtils.js';
import {
  buildManualCoachRoutine,
  generateAntiSaturationRoutine,
} from '../utils/routineEngine.js';
import {
  listRealSerialPorts,
  openPhysicalTurnstile,
  recordTurnstileHardwareError,
} from '../utils/turnstileSerial.js';
import { defaultDigitalPersonaBridge } from '../utils/digitalPersonaBridge.js';
import { buildRealtimeCheckinDisplay } from '../utils/realtimeAccessService.js';
import { belongsToGym, filterByGym, resolveGymId } from '../utils/tenant.js';
import { buildCheckinWhatsAppMessage, sendWhatsAppAuto } from '../utils/whatsapp.js';

function findMemberByCredential(members, { memberId, huellaId }) {
  if (memberId) {
    const byId = members.find((m) => m.id === String(memberId).trim());
    if (byId) return byId;
  }
  if (huellaId) {
    const target = String(huellaId).trim().toLowerCase();
    const byFingerprint = members.find(
      (m) => String(m.huellaId || '').toLowerCase() === target
    );
    if (byFingerprint) return byFingerprint;
  }
  return null;
}

export function createAccessRouter({ serialPortClass, fingerprintBridge, realtimeAccess } = {}) {
  const router = Router();
  const dpBridge = fingerprintBridge || defaultDigitalPersonaBridge;

  // GET /api/access/stream (Server-Sent Events real-time stream for 2nd Monitor & Reception)
  router.get('/stream', (req, res) => {
    if (!realtimeAccess) {
      res.status(503).json({ ok: false, error: { message: 'SSE stream unavailable.' } });
      return;
    }
    realtimeAccess.addSseClient(req, res);
  });

  // GET /api/access/status
  router.get(
    '/status',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const scopedMembers = filterByGym(data.members, gymId);
      const scopedLogs = filterByGym(data.accessLogs || [], gymId);
      res.json({
        ok: true,
        gym_id: gymId,
        enGymAhora: data.gym.enGymAhora,
        capacidadMaxima: data.gym.capacidadMaxima,
        totalMiembros: scopedMembers.length,
        modoSalida: data.gym.modoSalida,
        torniquete: data.gym.torniquete,
        usbReader: data.gym.usbReader || {
          puerto: 'DigitalPersona U.are.U 4500',
          conectado: false,
          estado: 'sin_probar',
          ultimaPruebaAt: null,
          mensaje: 'Presiona Probar lector para verificar conexión física DigitalPersona.',
        },
        monitorStatus: realtimeAccess ? realtimeAccess.getStatus() : null,
        lastCheckinDisplay: data.lastCheckinDisplay || null,
        ultimosAccesos: scopedLogs.slice(0, 20),
      });
    })
  );

  // GET /api/access/ports (real SerialPort.list() connected in Windows/OS right now)
  const listPortsHandler = asyncHandler(async (req, res) => {
    const [data, realPorts] = await Promise.all([
      store.read(),
      listRealSerialPorts(serialPortClass),
    ]);
    const usbReader = data.gym.usbReader || { puerto: 'AUTO', conectado: true };
    const turnstileUsb = data.gym.turnstileUsb || { puerto: 'AUTO', baudRate: 9600 };
    res.json({
      ok: true,
      puertoActual: turnstileUsb.puerto || usbReader.puerto || 'AUTO',
      baudRateActual: turnstileUsb.baudRate || 9600,
      detectedHardware: realPorts.map((p) => p.path),
      ports: realPorts,
    });
  });

  router.get('/ports', listPortsHandler);
  router.get('/usb-ports', listPortsHandler);

  // POST /api/access/test-usb (real DigitalPersona U.are.U 4500 probe — no simulation)
  router.post(
    '/test-usb',
    asyncHandler(async (req, res) => {
      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) ac.abort();
      });

      let probeRes = null;
      let probeError = null;
      const runProbe = () => dpBridge.probeReader({ signal: ac.signal });
      try {
        probeRes = realtimeAccess
          ? await realtimeAccess.withEnrollmentPause(runProbe)
          : await runProbe();
      } catch (err) {
        probeError = err;
      }

      if (probeError || !probeRes?.ok) {
        const failMessage =
          probeError?.message ||
          'No se pudo conectar con el lector DigitalPersona.';
        await store.update((draft) => {
          const nowIso = new Date().toISOString();
          draft.gym.usbReader = {
            puerto: probeRes?.deviceName || draft.gym.usbReader?.puerto || 'DigitalPersona USB',
            conectado: false,
            estado: 'sin_respuesta',
            modoSimulacion: false,
            sdkKind: probeRes?.sdkKind || null,
            ultimaPruebaAt: nowIso,
            mensaje: failMessage,
          };
          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            timestamp: nowIso,
            accion: 'USB_LECTOR_SIN_RESPUESTA',
            detalle: failMessage,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
          return { state: draft, result: draft.gym.usbReader };
        });

        throw new AppError(
          failMessage,
          502,
          probeError?.code || 'DIGITALPERSONA_UNAVAILABLE',
          probeError?.details || undefined
        );
      }

      const tested = await store.update((draft) => {
        const nowIso = new Date().toISOString();
        const readerLabel = probeRes.readerName || probeRes.deviceName || 'DigitalPersona U.are.U 4500';
        const mensaje =
          probeRes.mensaje || `Lector DigitalPersona conectado y listo (${readerLabel}).`;

        draft.gym.usbReader = {
          puerto: readerLabel,
          conectado: true,
          estado: 'conectado',
          modoSimulacion: false,
          sdkKind: probeRes.sdkKind || 'DPFP',
          serialNumber: probeRes.serialNumber || '',
          deviceId: probeRes.deviceId || '',
          ultimaPruebaAt: nowIso,
          mensaje,
        };

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'USB_LECTOR_CONECTADO',
          detalle: `${readerLabel} — ${mensaje}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return { state: draft, result: draft.gym.usbReader };
      });

      res.json({
        ok: true,
        conectado: tested.conectado,
        estado: tested.estado,
        puerto: tested.puerto,
        sdkKind: tested.sdkKind,
        modoSimulacion: false,
        modoReal: true,
        mensaje: tested.mensaje,
        usbReader: tested,
      });
    })
  );

  // POST /api/access/capture-usb-step
  // Waits for a real physical finger placement on DigitalPersona U.are.U 4500 (never simulates)
  router.post(
    '/capture-usb-step',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const step = Math.min(3, Math.max(1, Number(body.step) || 1));
      const timeoutMs = Math.min(60000, Math.max(3000, Number(body.timeoutMs) || 25000));
      const priorSamples = Array.isArray(body.priorSamples)
        ? body.priorSamples.filter((s) => typeof s === 'string' && s.trim())
        : [];

      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) ac.abort();
      });

      let captureRes;
      const runCap = () =>
        dpBridge.captureFingerprintSample({
          step,
          timeoutMs,
          purpose: 'enroll',
          signal: ac.signal,
        });
      try {
        captureRes = realtimeAccess
          ? await realtimeAccess.withEnrollmentPause(runCap)
          : await runCap();
      } catch (err) {
        const msg =
          err?.message || 'No se pudo conectar con el lector DigitalPersona.';
        throw new AppError(msg, 502, err?.code || 'DIGITALPERSONA_CAPTURE_ERROR', err?.details);
      }

      if (!captureRes?.ok || !captureRes.templateBase64) {
        throw new AppError(
          captureRes?.error || 'No se pudo capturar la muestra de huella desde DigitalPersona.',
          502,
          'DIGITALPERSONA_CAPTURE_ERROR'
        );
      }

      const allSamples = [...priorSamples, captureRes.templateBase64];
      let finalTemplateBase64 = captureRes.templateBase64;
      let finalFpHash = captureRes.fpHash || '';
      let huellaId = null;

      if (step >= 3) {
        if (allSamples.length >= 3 && typeof dpBridge.enrollFingerprintTemplate === 'function') {
          try {
            const enrolled = await dpBridge.enrollFingerprintTemplate({
              samples: allSamples.slice(0, 3),
              signal: ac.signal,
            });
            if (enrolled?.enrolledTemplateBase64) {
              finalTemplateBase64 = enrolled.enrolledTemplateBase64;
            }
            if (enrolled?.fpHash) {
              finalFpHash = enrolled.fpHash;
            }
          } catch (err) {
            throw new AppError(
              err?.message || 'No se pudo consolidar la plantilla de huella (3 lecturas).',
              422,
              err?.code || 'DIGITALPERSONA_ENROLL_ERROR'
            );
          }
        }

        const data = await store.read();
        const used = new Set(
          (data.members || []).filter((m) => m.huellaId).map((m) => String(m.huellaId).toLowerCase())
        );
        const hashSuffix = (finalFpHash || Date.now().toString(16)).slice(0, 6).toUpperCase();
        let candidate = `DP-${hashSuffix}`;
        while (used.has(candidate.toLowerCase())) {
          candidate = `DP-${Math.floor(100000 + Math.random() * 899999)}`;
        }
        huellaId = candidate;
      }

      const progreso = step === 1 ? 33 : step === 2 ? 66 : 100;
      const mensaje =
        step === 1
          ? 'Lectura 1 de 3 capturada ✓ Coloca el dedo nuevamente...'
          : step === 2
          ? 'Lectura 2 de 3 capturada ✓ Coloca el dedo una última vez...'
          : 'Huella registrada correctamente ✓';

      res.json({
        ok: true,
        step,
        progreso,
        completado: step >= 3,
        puerto: captureRes.readerName || captureRes.deviceName || 'DigitalPersona U.are.U 4500',
        fisicoDetectado: true,
        modoSimulacion: false,
        sdkKind: captureRes.sdkKind || 'DPFP',
        quality: captureRes.quality || 'GOOD',
        format: captureRes.format || 'DPFP_FEATURESET',
        sampleBase64: captureRes.templateBase64,
        templateBase64: finalTemplateBase64,
        fpHash: finalFpHash,
        huellaId,
        mensaje,
      });
    })
  );

  // POST /api/access/capture-usb-stream
  // Streams real-time NDJSON steps (ready -> 1/3 33% -> 2/3 66% -> 3/3 100%) directly as DigitalPersona OnComplete fires
  router.post(
    '/capture-usb-stream',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const timeoutMs = Math.min(60000, Math.max(3000, Number(body.timeoutMs) || 30000));
      const memberId = typeof body.memberId === 'string' && body.memberId.trim() ? body.memberId.trim() : '';

      const ac = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) ac.abort();
      });

      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const writeNdjson = (obj) => {
        if (!res.writableEnded) {
          res.write(`${JSON.stringify(obj)}\n`);
        }
      };

      const assignUniqueHuellaId = (members, fpHash) => {
        const used = new Set(
          (members || []).filter((m) => m.huellaId).map((m) => String(m.huellaId).toLowerCase())
        );
        const hashSuffix = (fpHash || Date.now().toString(16)).slice(0, 6).toUpperCase();
        let candidate = `DP-${hashSuffix}`;
        while (used.has(candidate.toLowerCase())) {
          candidate = `DP-${Math.floor(100000 + Math.random() * 899999)}`;
        }
        return candidate;
      };

      const runStream = () =>
        dpBridge.captureEnrollmentStream({
          steps: 3,
          timeoutMs,
          signal: ac.signal,
          onEvent: async (evt) => {
            if (!evt || ac.signal.aborted) return;

            if (evt.ok === false || evt.type === 'error') {
              writeNdjson({
                ok: false,
                type: 'error',
                code: evt.code || 'DIGITALPERSONA_CAPTURE_ERROR',
                error: { message: evt.error || 'No se pudo conectar con el lector DigitalPersona.' },
              });
              return;
            }

            if (evt.type === 'complete' || evt.completado) {
              const snapshot = await store.read();
              const huellaId = assignUniqueHuellaId(snapshot.members, evt.fpHash);
              const puertoUsb = evt.readerName || 'DigitalPersona U.are.U 4500';
              let savedToDb = false;

              if (memberId) {
                await store.update((draft) => {
                  const idx = draft.members.findIndex((m) => m.id === memberId);
                  if (idx === -1) {
                    throw new AppError(`Socio no encontrado: ${memberId}`, 404, 'MEMBER_NOT_FOUND');
                  }
                  const finalHuellaId = assignUniqueHuellaId(
                    draft.members.filter((m) => m.id !== memberId),
                    evt.fpHash
                  );
                  draft.members[idx] = {
                    ...draft.members[idx],
                    huellaId: finalHuellaId,
                    huellaTemplate: evt.templateBase64 || '',
                    huellaFpHash: evt.fpHash || '',
                    huellaFormat: evt.format || 'DPFP_TEMPLATE',
                    huellaRegistradaAt: new Date().toISOString(),
                    huellaPuertoUsb: puertoUsb,
                  };
                  draft.bitacora.unshift({
                    id: `BIT-${Date.now().toString().slice(-6)}`,
                    timestamp: new Date().toISOString(),
                    accion: 'HUELLA_REGISTRADA',
                    detalle: `${draft.members[idx].nombre} (${memberId}) · ${finalHuellaId} (${puertoUsb})`,
                  });
                  draft.bitacora = draft.bitacora.slice(0, 100);
                  savedToDb = true;
                  return { state: draft, result: draft.members[idx] };
                });
              }

              const latest = await store.read();
              const persistedMember = memberId
                ? latest.members.find((m) => m.id === memberId)
                : null;

              writeNdjson({
                ...evt,
                ok: true,
                type: 'complete',
                step: 3,
                progreso: 100,
                completado: true,
                fisicoDetectado: true,
                modoSimulacion: false,
                puerto: puertoUsb,
                huellaId: persistedMember?.huellaId || huellaId,
                savedToDb,
              });
              return;
            }

            writeNdjson({
              ...evt,
              ok: true,
              fisicoDetectado: true,
              modoSimulacion: false,
              puerto: evt.readerName || 'DigitalPersona U.are.U 4500',
            });
          },
        });

      try {
        if (realtimeAccess) {
          await realtimeAccess.withEnrollmentPause(runStream);
        } else {
          await runStream();
        }
      } catch (err) {
        if (!ac.signal.aborted) {
          writeNdjson({
            ok: false,
            type: 'error',
            code: err?.code || 'DIGITALPERSONA_CAPTURE_ERROR',
            error: {
              message: err?.message || 'No se pudo conectar con el lector DigitalPersona.',
              stderr: err?.stderr || '',
            },
          });
        }
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    })
  );

  // POST /api/access/test-turnstile (real SerialPort opening + "1\n" / "OPEN\n" + DTR/RTS)
  router.post(
    '/test-turnstile',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const currentData = await store.read();
      const prevTurn = currentData.gym.turnstileUsb || {
        puerto: 'AUTO',
        baudRate: 9600,
        ventanaSegundos: 5,
      };
      const cleanPort =
        typeof body.puerto === 'string' && body.puerto.trim()
          ? body.puerto.trim().slice(0, 40)
          : prevTurn.puerto || 'AUTO';
      const baudRate =
        body.baudRate !== undefined
          ? Math.max(300, Math.round(Number(body.baudRate) || 9600))
          : Math.max(300, Math.round(Number(prevTurn.baudRate) || 9600));
      const ventanaSegundos =
        body.ventanaSegundos !== undefined
          ? Math.min(30, Math.max(1, Math.round(Number(body.ventanaSegundos) || 5)))
          : Math.min(30, Math.max(1, Math.round(Number(prevTurn.ventanaSegundos) || 5)));

      let serialRes;
      try {
        serialRes = await openPhysicalTurnstile({
          puerto: cleanPort,
          baudRate,
          pulseMs: Number(body.pulseMs) || 600,
          ...(serialPortClass ? { SerialPortImpl: serialPortClass } : {}),
        });
      } catch (err) {
        const osMsg = err?.message || `No se pudo abrir el puerto ${cleanPort}.`;
        await recordTurnstileHardwareError(store, {
          puerto: cleanPort,
          baudRate,
          ventanaSegundos,
          osMsg,
        });
        throw new AppError(osMsg, 502, 'SERIAL_PORT_ERROR', {
          puerto: cleanPort,
          baudRate,
        });
      }

      const tested = await store.update((draft) => {
        const nowIso = new Date().toISOString();
        const pulseMs = serialRes.pulseMs || 600;
        const mensaje = `Pulso rápido (${pulseMs}ms) enviado a ${serialRes.puerto} (${serialRes.baudRate} baud) ✓.`;

        draft.gym.turnstileUsb = {
          puerto: serialRes.puerto,
          baudRate: serialRes.baudRate,
          ventanaSegundos,
          pulseMs,
          conectado: true,
          estado: 'conectado',
          modoSimulacion: false,
          ultimaPruebaAt: nowIso,
          mensaje,
        };

        draft.gym.torniquete = {
          estado: 'pulso_enviado',
          puertoUsb: serialRes.puerto,
          baudRate: serialRes.baudRate,
          pulseMs,
          modoSimulacion: false,
          pulsoEnviado: true,
          señales: serialRes.señales,
          origenUltimaApertura: 'prueba',
          motivoUltimaApertura: `Prueba pulso rápido (${pulseMs}ms · ${serialRes.puerto})`,
          ultimaAperturaAt: nowIso,
          cierraEnAt: new Date(Date.now() + pulseMs).toISOString(),
          ventanaSegundos,
          totalAperturasHoy: (draft.gym.torniquete?.totalAperturasHoy || 0) + 1,
        };

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'TORNIQUETE_USB_TEST_OK',
          detalle: `${serialRes.puerto} @ ${serialRes.baudRate} (pulso ${pulseMs}ms) — Señal enviada`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            respondio: true,
            conectado: true,
            estado: 'conectado',
            modoSimulacion: false,
            modoReal: true,
            puerto: serialRes.puerto,
            baudRate: serialRes.baudRate,
            pulseMs,
            ventanaSegundos,
            señales: serialRes.señales,
            mensaje,
            turnstileUsb: draft.gym.turnstileUsb,
            torniquete: draft.gym.torniquete,
          },
        };
      });

      res.json({ ok: true, ...tested });
    })
  );

  // POST /api/access/checkin
  router.post(
    '/checkin',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const body = req.body || {};
      let { memberId, huellaId, probeTemplateBase64, scanFromReader, franjaHoraria } = body;

      const snapshot = await store.read();
      const gymId = resolveGymId(req, snapshot);

      // Physical 1-touch verification from DigitalPersona U.are.U 4500 reader
      if (scanFromReader === true && !probeTemplateBase64) {
        const ac = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) ac.abort();
        });
        let captureRes;
        const runVerifyCap = () =>
          dpBridge.captureFingerprintSample({
            step: 1,
            timeoutMs: Math.min(60000, Math.max(3000, Number(body.timeoutMs) || 25000)),
            purpose: 'verify',
            signal: ac.signal,
          });
        try {
          captureRes = realtimeAccess
            ? await realtimeAccess.withEnrollmentPause(runVerifyCap)
            : await runVerifyCap();
        } catch (err) {
          throw new AppError(
            err?.message || 'No se pudo conectar con el lector DigitalPersona.',
            502,
            err?.code || 'DIGITALPERSONA_CAPTURE_ERROR',
            err?.details
          );
        }
        probeTemplateBase64 = captureRes?.templateBase64 || '';
      }

      if (probeTemplateBase64) {
        const candidates = filterByGym(snapshot.members || [], gymId)
          .filter((m) => typeof m.huellaTemplate === 'string' && m.huellaTemplate.trim())
          .map((m) => ({
            memberId: m.id,
            huellaId: m.huellaId || '',
            templateBase64: m.huellaTemplate,
          }));

        if (candidates.length === 0) {
          throw new AppError(
            'No hay socios con plantilla de huella DigitalPersona registrada aún.',
            404,
            'NO_ENROLLED_TEMPLATES'
          );
        }

        let verifyRes;
        try {
          verifyRes = await dpBridge.identifyMemberByFingerprint({
            probeBase64: probeTemplateBase64,
            candidates,
          });
        } catch (err) {
          throw new AppError(
            err?.message || 'No se pudo conectar con el lector DigitalPersona.',
            502,
            err?.code || 'DIGITALPERSONA_VERIFY_ERROR',
            err?.details
          );
        }

        if (!verifyRes?.matched || !verifyRes.memberId) {
          throw new AppError(
            'Huella no reconocida en el padrón de socios.',
            404,
            'FINGERPRINT_NOT_RECOGNIZED'
          );
        }
        memberId = verifyRes.memberId;
        huellaId = verifyRes.huellaId || huellaId;
      }

      if (!memberId && !huellaId) {
        throw new AppError(
          'Debes escanear huella física (scanFromReader) o enviar memberId / huellaId para el check-in.',
          400,
          'MISSING_CREDENTIAL'
        );
      }

      // First check member validity & expiry without mutating or opening hardware
      const previewIdx = snapshot.members.findIndex((m) => {
        if (!belongsToGym(m, gymId)) return false;
        if (memberId && m.id === String(memberId).trim()) return true;
        if (
          huellaId &&
          String(m.huellaId || '').toLowerCase() === String(huellaId).trim().toLowerCase()
        ) {
          return true;
        }
        return false;
      });
      if (previewIdx === -1) {
        throw new AppError('Socio o huella no registrada.', 404, 'MEMBER_NOT_FOUND');
      }

      const previewMember = snapshot.members[previewIdx];
      const previewEnriched = enrichMember(previewMember);

      let serialRes = null;
      if (previewEnriched.estadoVencimiento !== 'vencido') {
        const turnstileCfg = snapshot.gym.turnstileUsb || {
          puerto: 'AUTO',
          baudRate: 9600,
          ventanaSegundos: 5,
        };
        const cfgPort = turnstileCfg.puerto || 'AUTO';
        const cfgBaud = Math.max(300, Math.round(Number(turnstileCfg.baudRate) || 9600));
        const cfgSeconds = Math.min(
          30,
          Math.max(1, Math.round(Number(turnstileCfg.ventanaSegundos) || 5))
        );

        try {
          serialRes = await openPhysicalTurnstile({
            puerto: cfgPort,
            baudRate: cfgBaud,
            pulseMs: Number(body.pulseMs) || 600,
            ...(serialPortClass ? { SerialPortImpl: serialPortClass } : {}),
          });
        } catch (err) {
          const osMsg = err?.message || `No se pudo abrir el puerto ${cfgPort}.`;
          await recordTurnstileHardwareError(store, {
            puerto: cfgPort,
            baudRate: cfgBaud,
            ventanaSegundos: cfgSeconds,
            osMsg,
          });
          throw new AppError(osMsg, 502, 'SERIAL_PORT_ERROR', {
            puerto: cfgPort,
            baudRate: cfgBaud,
          });
        }
      }

      const outcome = await store.update((draft) => {
        const idx = draft.members.findIndex((m) => {
          if (!belongsToGym(m, gymId)) return false;
          if (memberId && m.id === String(memberId).trim()) return true;
          if (huellaId && String(m.huellaId || '').toLowerCase() === String(huellaId).trim().toLowerCase()) {
            return true;
          }
          return false;
        });

        if (idx === -1) {
          throw new AppError('Socio o huella no registrada.', 404, 'MEMBER_NOT_FOUND');
        }

        const rawMember = draft.members[idx];
        const enriched = enrichMember(rawMember);
        const nowIso = new Date().toISOString();
        const metodo = huellaId ? 'huella' : 'manual';

        if (enriched.estadoVencimiento === 'vencido') {
          const deniedLog = {
            id: `ACC-${Date.now().toString().slice(-6)}`,
            timestamp: nowIso,
            tipo: 'checkin',
            memberId: rawMember.id,
            memberNombre: rawMember.nombre,
            metodo,
            permitido: false,
            motivo: `Membresía vencida (${enriched.diasVencido} día(s))`,
          };
          draft.accessLogs.unshift(deniedLog);
          draft.accessLogs = draft.accessLogs.slice(0, 100);

          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            timestamp: nowIso,
            accion: 'CHECKIN_DENEGADO',
            detalle: `${rawMember.nombre} — Membresía vencida hace ${enriched.diasVencido} día(s).`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);

          const checkinDisplay = buildRealtimeCheckinDisplay({
            allowed: false,
            resultado: 'Acceso Denegado',
            detalle: deniedLog.motivo,
            member: enriched,
            turnstileSeconds: 0,
            turnstilePuerto: draft.gym?.turnstileUsb?.puerto || 'COM18',
            turnstileOpened: false,
          });
          draft.lastCheckinDisplay = checkinDisplay;

          return {
            state: draft,
            result: {
              permitido: false,
              motivo: deniedLog.motivo,
              member: enriched,
              checkinDisplay,
              accessLogs: draft.accessLogs.slice(0, 30),
              enGymAhora: draft.gym.enGymAhora,
              torniquete: draft.gym.torniquete,
              turnstileUsb: draft.gym.turnstileUsb,
              rutina: null,
              whatsapp: null,
            },
          };
        }

        // Allowed check-in + physical turnstile pulse opened
        draft.members[idx] = {
          ...rawMember,
          enPiso: true,
          ultimaVisitaAt: nowIso,
        };

        draft.gym.enGymAhora = Math.min(
          draft.gym.capacidadMaxima,
          (Number(draft.gym.enGymAhora) || 0) + 1
        );

        const ventanaSegundos = Number(draft.gym?.turnstileUsb?.ventanaSegundos) || 5;
        const pulseMs = serialRes?.pulseMs || 600;
        const puertoUsb = serialRes?.puerto || 'COM18';
        const baudRate = serialRes?.baudRate || 9600;

        draft.gym.turnstileUsb = {
          ...(draft.gym.turnstileUsb || {}),
          puerto: puertoUsb,
          baudRate,
          ventanaSegundos,
          pulseMs,
          conectado: true,
          estado: 'conectado',
          modoSimulacion: false,
          ultimaPruebaAt: nowIso,
          mensaje: `Pulso rápido (${pulseMs}ms) enviado en ${puertoUsb} (${baudRate} baud) para ${rawMember.nombre}.`,
        };

        draft.gym.torniquete = {
          estado: 'pulso_enviado',
          puertoUsb,
          baudRate,
          pulseMs,
          modoSimulacion: false,
          modoReal: true,
          pulsoEnviado: true,
          señales: serialRes?.señales || ['1\\n', 'OPEN\\n', 'DTR=true->false', 'RTS=true->false'],
          origenUltimaApertura: 'automatico',
          motivoUltimaApertura: `Check-in ${rawMember.nombre} (${puertoUsb} · ${pulseMs}ms)`,
          ultimaAperturaAt: nowIso,
          cierraEnAt: new Date(Date.now() + pulseMs).toISOString(),
          ventanaSegundos,
          totalAperturasHoy: (draft.gym.torniquete?.totalAperturasHoy || 0) + 1,
        };

        const fallbackCoach =
          rawMember.coachAsignado || draft.gym.coachPrincipal || 'Coach Principal';
        const manualResolved = rawMember.rutinaManual
          ? buildManualCoachRoutine({
              manualRoutine: rawMember.rutinaManual,
              machines: draft.machines,
              franjaHoraria,
              fallbackCoachNombre: fallbackCoach,
            })
          : null;

        const rutina =
          manualResolved ||
          generateAntiSaturationRoutine({
            machines: draft.machines,
            objetivo: rawMember.objetivo || 'hipertrofia',
            nivel: rawMember.nivel || 'intermedio',
            franjaHoraria,
            sexo: rawMember.sexo || 'hombre',
            plantillasRutina: draft.gym?.plantillasRutina,
            memberSchedule: rawMember.rutinaSemanal,
            coachNombre: fallbackCoach,
          });

        const whatsappDraft = buildCheckinWhatsAppMessage({
          gym: draft.gym,
          member: rawMember,
          membershipSummary: enriched,
          routine: rutina,
        });

        const allowedLog = {
          id: `ACC-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          tipo: 'checkin',
          memberId: rawMember.id,
          memberNombre: rawMember.nombre,
          metodo,
          permitido: true,
          motivo:
            enriched.estadoVencimiento === 'por_vencer'
              ? `Acceso concedido (por vencer en ${enriched.diasRestantes} día(s))`
              : 'Membresía al día',
        };
        draft.accessLogs.unshift(allowedLog);
        draft.accessLogs = draft.accessLogs.slice(0, 100);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'CHECKIN_PERMITIDO',
          detalle: `${rawMember.nombre} (${metodo}) · Aforo ${draft.gym.enGymAhora}/${draft.gym.capacidadMaxima}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        const enrichedUpdated = enrichMember(draft.members[idx]);
        const checkinDisplay = buildRealtimeCheckinDisplay({
          allowed: true,
          resultado: `Acceso Concedido · ${puertoUsb} abierto`,
          detalle: `${allowedLog.motivo} · Pulso ${pulseMs}ms en ${puertoUsb}`,
          member: enrichedUpdated,
          routine: rutina,
          whatsapp: whatsappDraft
            ? { textoPlano: whatsappDraft.text, waLink: whatsappDraft.waLink }
            : null,
          turnstileSeconds: 1,
          turnstilePuerto: puertoUsb,
          turnstileOpened: Boolean(serialRes),
        });
        draft.lastCheckinDisplay = checkinDisplay;

        return {
          state: draft,
          result: {
            permitido: true,
            motivo: allowedLog.motivo,
            member: enrichedUpdated,
            checkinDisplay,
            accessLogs: draft.accessLogs.slice(0, 30),
            enGymAhora: draft.gym.enGymAhora,
            torniquete: draft.gym.torniquete,
            turnstileUsb: draft.gym.turnstileUsb,
            rutina,
            whatsappDraft,
            gymSnapshot: draft.gym,
          },
        };
      });

      let whatsappAutoResult = null;
      if (outcome.permitido && outcome.whatsappDraft) {
        whatsappAutoResult = await sendWhatsAppAuto({
          gym: outcome.gymSnapshot,
          member: outcome.member,
          text: outcome.whatsappDraft.text,
        });
      }

      realtimeAccess?.broadcastCheckin({
        permitido: outcome.permitido,
        motivo: outcome.motivo,
        member: outcome.member,
        checkinDisplay: outcome.checkinDisplay,
        accessLogs: outcome.accessLogs,
        enGymAhora: outcome.enGymAhora,
        torniquete: outcome.torniquete,
        turnstileUsb: outcome.turnstileUsb,
        origen: 'api_checkin',
      });

      const payload = {
        ok: true,
        permitido: outcome.permitido,
        motivo: outcome.motivo,
        member: outcome.member,
        checkinDisplay: outcome.checkinDisplay,
        enGymAhora: outcome.enGymAhora,
        torniquete: outcome.torniquete,
        rutina: outcome.rutina,
        whatsapp: outcome.whatsappDraft
          ? {
              textoPlano: outcome.whatsappDraft.text,
              waLink: outcome.whatsappDraft.waLink,
              autoEnvio: whatsappAutoResult,
            }
          : null,
      };

      saveIdempotency(req, 200, payload);
      res.json(payload);
    })
  );

  // POST /api/access/checkout
  router.post(
    '/checkout',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const { memberId, huellaId } = body;

      const result = await store.update((draft) => {
        const modoSalida = draft.gym.modoSalida || 'boton';
        const nowIso = new Date().toISOString();

        if (modoSalida === 'huella') {
          if (!memberId && !huellaId) {
            throw new AppError(
              'modoSalida está configurado en "huella"; debes enviar memberId o huellaId.',
              400,
              'EXIT_CREDENTIAL_REQUIRED'
            );
          }

          const member = findMemberByCredential(draft.members, { memberId, huellaId });
          if (!member) {
            throw new AppError('Socio o huella no registrada para salida.', 404, 'MEMBER_NOT_FOUND');
          }

          member.enPiso = false;
          draft.gym.enGymAhora = Math.max(0, (Number(draft.gym.enGymAhora) || 0) - 1);

          const exitLog = {
            id: `ACC-${Date.now().toString().slice(-6)}`,
            timestamp: nowIso,
            tipo: 'checkout',
            memberId: member.id,
            memberNombre: member.nombre,
            metodo: 'huella',
            permitido: true,
            motivo: 'Salida validada con huella',
          };
          draft.accessLogs.unshift(exitLog);
          draft.accessLogs = draft.accessLogs.slice(0, 100);

          return {
            state: draft,
            result: {
              modoSalida,
              enGymAhora: draft.gym.enGymAhora,
              member: enrichMember(member),
              log: exitLog,
            },
          };
        }

        // modoSalida === 'boton' (conteo aproximado sin requerir socio)
        draft.gym.enGymAhora = Math.max(0, (Number(draft.gym.enGymAhora) || 0) - 1);
        const exitLog = {
          id: `ACC-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          tipo: 'checkout',
          memberId: null,
          memberNombre: 'Salida general (botón)',
          metodo: 'boton',
          permitido: true,
          motivo: 'Conteo aproximado por botón de salida',
        };
        draft.accessLogs.unshift(exitLog);
        draft.accessLogs = draft.accessLogs.slice(0, 100);

        return {
          state: draft,
          result: {
            modoSalida,
            enGymAhora: draft.gym.enGymAhora,
            member: null,
            log: exitLog,
          },
        };
      });

      res.json({ ok: true, ...result });
    })
  );

  return router;
}

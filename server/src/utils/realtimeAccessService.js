import { enrichMember } from './memberUtils.js';
import {
  buildManualCoachRoutine,
  generateAntiSaturationRoutine,
} from './routineEngine.js';
import {
  openPhysicalTurnstile,
  recordTurnstileHardwareError,
} from './turnstileSerial.js';
import { buildCheckinWhatsAppMessage, sendWhatsAppAuto } from './whatsapp.js';

function formatTimeNowEs(date = new Date()) {
  try {
    return date.toLocaleTimeString('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return date.toISOString().slice(11, 19);
  }
}

function getCandidateListFromData(data) {
  return (data?.members || [])
    .filter((m) => typeof m.huellaTemplate === 'string' && m.huellaTemplate.trim())
    .map((m) => ({
      memberId: m.id,
      huellaId: m.huellaId || '',
      templateBase64: m.huellaTemplate,
    }));
}

export function buildRealtimeCheckinDisplay({
  allowed,
  resultado,
  detalle,
  member,
  routine = null,
  whatsapp = null,
  turnstileSeconds = 5,
  turnstilePuerto = 'COM18',
  turnstileOpened = false,
  turnstileError = '',
}) {
  return {
    timestamp: Date.now(),
    hora: formatTimeNowEs(),
    allowed: Boolean(allowed),
    resultado,
    detalle,
    member: member || {
      id: null,
      nombre: 'Huella no registrada',
      fotoUrl: '',
      sexo: 'hombre',
      estadoEtiqueta: 'No encontrada en padrón',
      estadoVencimiento: 'no_registrada',
      diasRestantes: 0,
      diasVencido: 0,
      mesesEnGym: 0,
      fechaVencimiento: '—',
      objetivo: 'Acude a recepción para registro',
      adeudoMXN: 0,
      adeudoEtiqueta: '$0',
    },
    routine,
    whatsapp,
    turnstileSeconds,
    turnstilePuerto,
    turnstileOpened,
    turnstileError,
  };
}

export function createRealtimeAccessService({
  store,
  dpBridge,
  serialPortClass,
} = {}) {
  const sseClients = new Set();
  let monitorEnabled = false;
  let pauseDepth = 0;
  let activeHandle = null;
  let restartTimer = null;
  let startingPromise = null;
  let scanQueue = Promise.resolve();
  let monitorStatus = {
    listening: false,
    pausedForEnrollment: false,
    readerName: 'DigitalPersona U.are.U 4500',
    error: '',
    lastScanAt: null,
  };

  function broadcast(eventName, payload) {
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      if (res.writableEnded || res.destroyed) {
        sseClients.delete(res);
        continue;
      }
      try {
        res.write(serialized);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function setMonitorStatus(patch) {
    monitorStatus = { ...monitorStatus, ...patch };
    broadcast('monitor_status', { monitorStatus });
  }

  async function addSseClient(req, res) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);

    try {
      const snapshot = await store.read();
      res.write(
        `event: snapshot\ndata: ${JSON.stringify({
          lastCheckinDisplay: snapshot.lastCheckinDisplay || null,
          accessLogs: (snapshot.accessLogs || []).slice(0, 30),
          enGymAhora: snapshot.gym?.enGymAhora || 0,
          capacidadMaxima: snapshot.gym?.capacidadMaxima || 120,
          torniquete: snapshot.gym?.torniquete || null,
          turnstileUsb: snapshot.gym?.turnstileUsb || null,
          usbReader: snapshot.gym?.usbReader || null,
          monitorStatus,
        })}\n\n`
      );
    } catch {
      // ignore initial snapshot failure
    }

    const ping = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(ping);
        sseClients.delete(res);
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
        sseClients.delete(res);
      }
    }, 15000);

    if (typeof ping.unref === 'function') ping.unref();

    req.on('close', () => {
      clearInterval(ping);
      sseClients.delete(res);
    });
  }

  async function processScannedFingerprint(evt) {
    const nowIso = new Date().toISOString();
    setMonitorStatus({ lastScanAt: nowIso });

    // Unknown fingerprint (does not match any stored DPFP.Template)
    if (!evt?.matched || !evt?.memberId) {
      const deniedResult = await store.update((draft) => {
        const deniedLog = {
          id: `ACC-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          tipo: 'checkin',
          memberId: null,
          memberNombre: 'Huella no reconocida',
          metodo: 'huella',
          permitido: false,
          motivo: 'Huella no registrada en el padrón de socios',
        };
        draft.accessLogs.unshift(deniedLog);
        draft.accessLogs = draft.accessLogs.slice(0, 100);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'CHECKIN_DENEGADO',
          detalle: 'Lectura continua DigitalPersona — Huella no reconocida.',
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        const checkinDisplay = buildRealtimeCheckinDisplay({
          allowed: false,
          resultado: 'Acceso Denegado',
          detalle: 'Huella no registrada en el sistema. Pasa a recepción.',
          member: null,
        });
        draft.lastCheckinDisplay = checkinDisplay;

        return {
          state: draft,
          result: {
            checkinDisplay,
            accessLogs: draft.accessLogs.slice(0, 30),
            enGymAhora: draft.gym.enGymAhora,
            torniquete: draft.gym.torniquete,
            turnstileUsb: draft.gym.turnstileUsb,
          },
        };
      });

      broadcast('checkin', {
        ...deniedResult,
        permitido: false,
        motivo: 'Huella no registrada',
        origen: 'digitalpersona_monitor',
      });
      return deniedResult;
    }

    // Matched member: verify active vs expired, open turnstile (COM18 / configured) if active
    const snapshot = await store.read();
    const matchedMember = snapshot.members.find((m) => m.id === evt.memberId);
    if (!matchedMember) return null;

    const previewEnriched = enrichMember(matchedMember);
    const turnstileCfg = snapshot.gym?.turnstileUsb || {
      puerto: 'COM18',
      baudRate: 9600,
      ventanaSegundos: 5,
    };
    const rawCfgPort = turnstileCfg.puerto || 'COM18';
    const targetPort = /^AUTO$/i.test(rawCfgPort) ? 'COM18' : rawCfgPort;
    const cfgBaud = Math.max(300, Math.round(Number(turnstileCfg.baudRate) || 9600));
    const cfgSeconds = Math.min(
      30,
      Math.max(1, Math.round(Number(turnstileCfg.ventanaSegundos) || 5))
    );

    let serialRes = null;
    let turnstileError = '';

    if (previewEnriched.estadoVencimiento !== 'vencido') {
      try {
        serialRes = await openPhysicalTurnstile({
          puerto: targetPort,
          baudRate: cfgBaud,
          pulseMs: 600,
          ...(serialPortClass ? { SerialPortImpl: serialPortClass } : {}),
        });
      } catch (err) {
        turnstileError = err?.message || `No se pudo abrir torniquete (${targetPort}).`;
        await recordTurnstileHardwareError(store, {
          puerto: targetPort,
          baudRate: cfgBaud,
          ventanaSegundos: cfgSeconds,
          osMsg: turnstileError,
        });
      }
    }

    const outcome = await store.update((draft) => {
      const idx = draft.members.findIndex((m) => m.id === evt.memberId);
      if (idx === -1) return { state: draft, result: null };

      const rawMember = draft.members[idx];
      const enriched = enrichMember(rawMember);

      if (enriched.estadoVencimiento === 'vencido') {
        const motivo = `Membresía vencida hace ${enriched.diasVencido} día(s)`;
        const deniedLog = {
          id: `ACC-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          tipo: 'checkin',
          memberId: rawMember.id,
          memberNombre: rawMember.nombre,
          metodo: 'huella',
          permitido: false,
          motivo,
        };
        draft.accessLogs.unshift(deniedLog);
        draft.accessLogs = draft.accessLogs.slice(0, 100);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'CHECKIN_DENEGADO',
          detalle: `${rawMember.nombre} (DigitalPersona) — ${motivo}.`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        const checkinDisplay = buildRealtimeCheckinDisplay({
          allowed: false,
          resultado: 'Acceso Denegado',
          detalle: motivo,
          member: enriched,
          turnstileSeconds: 0,
          turnstilePuerto: targetPort,
          turnstileOpened: false,
        });
        draft.lastCheckinDisplay = checkinDisplay;

        return {
          state: draft,
          result: {
            permitido: false,
            motivo,
            member: enriched,
            checkinDisplay,
            accessLogs: draft.accessLogs.slice(0, 30),
            enGymAhora: draft.gym.enGymAhora,
            torniquete: draft.gym.torniquete,
            turnstileUsb: draft.gym.turnstileUsb,
          },
        };
      }

      // Active membership: mark on floor, update turnstile + routine + lastCheckinDisplay
      draft.members[idx] = {
        ...rawMember,
        enPiso: true,
        ultimaVisitaAt: nowIso,
      };
      draft.gym.enGymAhora = Math.min(
        draft.gym.capacidadMaxima,
        (Number(draft.gym.enGymAhora) || 0) + 1
      );

      if (serialRes) {
        draft.gym.turnstileUsb = {
          ...(draft.gym.turnstileUsb || {}),
          puerto: serialRes.puerto,
          baudRate: serialRes.baudRate,
          ventanaSegundos: cfgSeconds,
          pulseMs: serialRes.pulseMs || 600,
          conectado: true,
          estado: 'conectado',
          modoSimulacion: false,
          ultimaPruebaAt: nowIso,
          mensaje: `Pulso rápido (${serialRes.pulseMs || 600}ms) enviado en ${serialRes.puerto} para ${rawMember.nombre}.`,
        };
        draft.gym.torniquete = {
          estado: 'pulso_enviado',
          puertoUsb: serialRes.puerto,
          baudRate: serialRes.baudRate,
          pulseMs: serialRes.pulseMs || 600,
          modoSimulacion: false,
          modoReal: true,
          pulsoEnviado: true,
          señales: serialRes.señales,
          origenUltimaApertura: 'huella_continua',
          motivoUltimaApertura: `Check-in huella ${rawMember.nombre} (${serialRes.puerto} · ${serialRes.pulseMs || 600}ms)`,
          ultimaAperturaAt: nowIso,
          cierraEnAt: new Date(Date.now() + (serialRes.pulseMs || 600)).toISOString(),
          ventanaSegundos: cfgSeconds,
          totalAperturasHoy: (draft.gym.torniquete?.totalAperturasHoy || 0) + 1,
        };
      }

      const fallbackCoach =
        rawMember.coachAsignado || draft.gym.coachPrincipal || 'Coach Principal';
      const manualResolved = rawMember.rutinaManual
        ? buildManualCoachRoutine({
            manualRoutine: rawMember.rutinaManual,
            machines: draft.machines,
            fallbackCoachNombre: fallbackCoach,
          })
        : null;

      const rutina =
        manualResolved ||
        generateAntiSaturationRoutine({
          machines: draft.machines,
          objetivo: rawMember.objetivo || 'hipertrofia',
          nivel: rawMember.nivel || 'intermedio',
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

      const motivo =
        enriched.estadoVencimiento === 'por_vencer'
          ? `Acceso concedido (por vencer en ${enriched.diasRestantes} día(s))`
          : 'Membresía al día';

      const allowedLog = {
        id: `ACC-${Date.now().toString().slice(-6)}`,
        timestamp: nowIso,
        tipo: 'checkin',
        memberId: rawMember.id,
        memberNombre: rawMember.nombre,
        metodo: 'huella',
        permitido: true,
        motivo,
      };
      draft.accessLogs.unshift(allowedLog);
      draft.accessLogs = draft.accessLogs.slice(0, 100);

      draft.bitacora.unshift({
        id: `BIT-${Date.now().toString().slice(-6)}`,
        timestamp: nowIso,
        accion: 'CHECKIN_PERMITIDO',
        detalle: `${rawMember.nombre} (DigitalPersona${serialRes ? ` · ${serialRes.puerto}` : ''}) · Aforo ${draft.gym.enGymAhora}/${draft.gym.capacidadMaxima}`,
      });
      draft.bitacora = draft.bitacora.slice(0, 100);

      const enrichedUpdated = enrichMember(draft.members[idx]);
      const checkinDisplay = buildRealtimeCheckinDisplay({
        allowed: true,
        resultado: serialRes
          ? `Acceso Concedido · ${serialRes.puerto} abierto`
          : 'Acceso Concedido',
        detalle: turnstileError
          ? `${motivo} (Aviso torniquete ${targetPort}: ${turnstileError})`
          : `${motivo} · Pulso ${serialRes?.pulseMs || 600}ms en ${serialRes?.puerto || targetPort}`,
        member: enrichedUpdated,
        routine: rutina,
        whatsapp: whatsappDraft
          ? { textoPlano: whatsappDraft.text, waLink: whatsappDraft.waLink }
          : null,
        turnstileSeconds: 1,
        turnstilePuerto: serialRes?.puerto || targetPort,
        turnstileOpened: Boolean(serialRes),
        turnstileError,
      });
      draft.lastCheckinDisplay = checkinDisplay;

      return {
        state: draft,
        result: {
          permitido: true,
          motivo,
          member: enrichedUpdated,
          checkinDisplay,
          accessLogs: draft.accessLogs.slice(0, 30),
          enGymAhora: draft.gym.enGymAhora,
          torniquete: draft.gym.torniquete,
          turnstileUsb: draft.gym.turnstileUsb,
          gymSnapshot: draft.gym,
          whatsappDraft,
        },
      };
    });

    if (!outcome) return null;

    if (outcome.permitido && outcome.whatsappDraft) {
      sendWhatsAppAuto({
        gym: outcome.gymSnapshot,
        member: outcome.member,
        text: outcome.whatsappDraft.text,
      }).catch(() => {});
    }

    const { gymSnapshot, whatsappDraft, ...publicPayload } = outcome;
    broadcast('checkin', {
      ...publicPayload,
      origen: 'digitalpersona_monitor',
    });
    return publicPayload;
  }

  function scheduleRestart(delayMs = 4500) {
    if (!monitorEnabled || pauseDepth > 0 || restartTimer) return;
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (monitorEnabled && pauseDepth === 0) {
        startContinuousMonitor().catch(() => {});
      }
    }, delayMs);
    if (typeof restartTimer.unref === 'function') restartTimer.unref();
  }

  async function startContinuousMonitor() {
    monitorEnabled = true;
    if (pauseDepth > 0) return;
    if (activeHandle?.isRunning()) return;
    if (startingPromise) return startingPromise;
    if (typeof dpBridge?.spawnContinuousMonitor !== 'function') return;

    startingPromise = (async () => {
      try {
        const snapshot = await store.read();
        const candidates = getCandidateListFromData(snapshot);
        const handle = await dpBridge.spawnContinuousMonitor({
          candidates,
          cooldownMs: 250,
          onReady: (evt) => {
            setMonitorStatus({
              listening: true,
              pausedForEnrollment: false,
              readerName: evt.readerName || 'DigitalPersona U.are.U 4500',
              error: '',
            });
          },
          onRetry: (evt) => {
            broadcast('reader_retry', evt);
          },
          onScan: (evt) => {
            scanQueue = scanQueue
              .then(() => processScannedFingerprint(evt))
              .catch((err) => {
                setMonitorStatus({ error: err?.message || 'Error procesando lectura.' });
              });
          },
          onError: (errMsg) => {
            activeHandle = null;
            setMonitorStatus({
              listening: false,
              error: String(errMsg || 'Monitor DigitalPersona detenido.'),
            });
            scheduleRestart(5000);
          },
        });
        activeHandle = handle;
      } catch (err) {
        setMonitorStatus({
          listening: false,
          error: err?.message || 'No se pudo iniciar escucha continua DigitalPersona.',
        });
        scheduleRestart(5000);
      } finally {
        startingPromise = null;
      }
    })();

    return startingPromise;
  }

  async function stopContinuousMonitor({ disable = false } = {}) {
    if (disable) monitorEnabled = false;
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    const current = activeHandle;
    activeHandle = null;
    if (current) {
      await current.stop();
    }
    setMonitorStatus({ listening: false });
  }

  async function withEnrollmentPause(fn) {
    const wasEnabled = monitorEnabled;
    pauseDepth += 1;
    if (activeHandle || startingPromise) {
      setMonitorStatus({ pausedForEnrollment: true, listening: false });
      await stopContinuousMonitor({ disable: false });
      await new Promise((r) => setTimeout(r, 180));
    }
    try {
      return await fn();
    } finally {
      pauseDepth = Math.max(0, pauseDepth - 1);
      if (pauseDepth === 0) {
        setMonitorStatus({ pausedForEnrollment: false });
        if (wasEnabled) {
          startContinuousMonitor().catch(() => {});
        }
      }
    }
  }

  async function refreshCandidates() {
    if (!activeHandle) return;
    try {
      const snapshot = await store.read();
      activeHandle.updateCandidates(getCandidateListFromData(snapshot));
    } catch {
      // ignore
    }
  }

  return {
    addSseClient,
    broadcast,
    broadcastCheckin: (payload) => broadcast('checkin', payload),
    processScannedFingerprint,
    refreshCandidates,
    startContinuousMonitor,
    stopContinuousMonitor,
    withEnrollmentPause,
    getStatus: () => monitorStatus,
    getClientCount: () => sseClients.size,
  };
}

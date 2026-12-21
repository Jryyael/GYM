import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  DoorOpen,
  Info,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  Ticket,
  UserCheck,
  X,
} from 'lucide-react';
import { PUBLIC_MEMBER_PORTAL_URL, loadGymState } from '../utils/storage.js';
import { buildGymTenantLinks } from '../utils/tenantRouting';
import { diffDaysFromToday, getLocalDateString } from '../utils/memberEnrich.js';
import { DEFAULT_MONITOR2_CONFIG } from '../utils/theme.js';
import { backendSync, subscribeAccessStream } from '../services/apiClient.js';
import {
  getSupabaseClient,
  resolveCanonicalGymId,
  subscribeRealtimeStreakRoulettes,
} from '../services/syncEngine';
import StreakRouletteWidget from './StreakRouletteWidget';
import {
  CHECKIN_BROADCAST_CHANNEL,
  JSO_CHECKIN_CHANNEL_NAME,
  LAST_CHECKIN_STORAGE_KEY,
  isNativeWebView2,
  subscribeBridgeEvents,
} from '../services/hardwareBridge.js';

function getMemberInitials(fullName = '') {
  const parts = String(fullName || 'S')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'JS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function convertJsoCheckinToDisplay(evt) {
  if (!evt || typeof evt !== 'object') return null;
  const status = evt.status || (evt.active === false ? 'denied' : 'granted');
  const rawM = evt.member && typeof evt.member === 'object' ? evt.member : null;
  if (status === 'unknown' || evt.matched === false) {
    return {
      allowed: false,
      detalle: evt.motivo || 'Huella no registrada en el sistema.',
      member: null,
      timestamp: evt.timestamp || Date.now(),
    };
  }
  const expDate = rawM?.expires_at || rawM?.expiry_date || rawM?.fechaVencimiento || '';
  const computedRemaining = expDate ? diffDaysFromToday(String(expDate).slice(0, 10)) : null;
  return {
    allowed: status === 'granted' || evt.matched === true,
    detalle: evt.motivo || (status === 'denied' ? 'Membresía vencida' : 'Acceso concedido'),
    member: {
      id: evt.memberId || rawM?.id || '',
      nombre: evt.nombre || evt.memberName || rawM?.name || rawM?.nombre || 'Socio',
      fotoUrl: evt.foto || rawM?.fotoUrl || rawM?.photo_url || '',
      tarifaHabitual: evt.plan || rawM?.plan || 'Mensualidad',
      fechaVencimiento: expDate,
      streak: Number(evt.streak ?? rawM?.streak ?? rawM?.rachaActual ?? 0) || 0,
      diasRestantes:
        typeof evt.diasRestantes === 'number' && evt.diasRestantes !== 0
          ? evt.diasRestantes
          : computedRemaining ?? 0,
      estadoVencimiento: status === 'denied' ? 'vencido' : 'al_dia',
    },
    timestamp: evt.timestamp || Date.now(),
  };
}
import {
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  generateSmartRoutine,
  getWeekdayKey,
  resolveManualCoachRoutine,
} from '../utils/routineEngine.js';

function splitFullNameParts(fullName = '') {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!clean) {
    return { nombre: '', paterno: '', materno: '' };
  }
  const parts = clean.split(' ');
  if (parts.length === 1) {
    return { nombre: parts[0], paterno: '', materno: '' };
  }
  if (parts.length === 2) {
    return { nombre: parts[0], paterno: parts[1], materno: '' };
  }
  if (parts.length === 3) {
    return { nombre: parts[0], paterno: parts[1], materno: parts[2] };
  }
  return {
    nombre: parts.slice(0, parts.length - 2).join(' '),
    paterno: parts[parts.length - 2],
    materno: parts[parts.length - 1],
  };
}

function getGymInitials(nombreGym = '') {
  const words = String(nombreGym || 'GYM')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'GYM';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function formatFullSpanishDate(date) {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('es-MX');
  }
}

function formatDigitalClock12h(date) {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleTimeString('es-MX');
  }
}

function isDateExpired(fechaStr) {
  if (!fechaStr || !/^\d{4}-\d{2}-\d{2}/.test(String(fechaStr))) return false;
  const iso = String(fechaStr).slice(0, 10);
  const todayIso = getLocalDateString();
  return iso < todayIso;
}

function MemberSilhouetteSvg() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-label="Silueta de socio"
      className="w-full h-full bg-neutral-100"
    >
      <circle cx="60" cy="40" r="22" fill="#171717" />
      <path
        d="M22 108 C22 80, 40 68, 60 68 C80 68, 98 80, 98 108 Z"
        fill="#171717"
      />
    </svg>
  );
}

function MonitorCheckinQrBadge({ slug = 'default' }) {
  const [svgMarkup, setSvgMarkup] = useState('');
  const qrTargetUrl =
    slug && slug !== 'default' && slug !== 'jso-centro'
      ? buildGymTenantLinks(slug, typeof window !== 'undefined' ? window.location.origin : '').portalUrl
      : PUBLIC_MEMBER_PORTAL_URL;
  useEffect(() => {
    let active = true;
    QRCode.toString(qrTargetUrl, {
      type: 'svg',
      width: 92,
      margin: 1,
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [qrTargetUrl]);

  if (!svgMarkup) return null;
  return (
    <div
      aria-label="Código QR de Check-in del Gimnasio"
      className="fixed bottom-16 right-4 z-20 rounded-xl border-2 border-neutral-900 bg-white p-2 shadow-xl flex flex-col items-center gap-1"
    >
      <div
        className="w-20 h-20 [&>svg]:w-full [&>svg]:h-full"
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />
      <div className="text-[10px] font-extrabold tracking-tight text-neutral-950">
        Escanea · /mi-gym
      </div>
    </div>
  );
}

export default function SecondMonitorView({
  initialState,
  onExitMonitor,
  onOpenTurnstile,
  onOpenTab,
}) {
  const [state, setState] = useState(() => {
    const init = initialState || loadGymState();
    return init ? { ...init, lastCheckinDisplay: null } : init;
  });
  const lastShownEventIdRef = useRef('');
  const lastShownMemberHitRef = useRef({ memberId: '', at: 0 });
  const [streamConnected, setStreamConnected] = useState(false);
  const [registroActivo, setRegistroActivo] = useState(true);
  const [activeCenterTab, setActiveCenterTab] = useState('rutina'); // 'rutina' | 'muestras'
  const [activeModal, setActiveModal] = useState(null); // null | 'membresias' | 'informacion'
  const [doorBusy, setDoorBusy] = useState(false);
  const [doorFeedback, setDoorFeedback] = useState('');
  const [liveSpinRoulette, setLiveSpinRoulette] = useState(null);
  const [liveRecentCheckins, setLiveRecentCheckins] = useState([]);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const channel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel('gymflow_monitor')
        : null;

    if (channel) {
      channel.onmessage = (event) => {
        if (event?.data?.type === 'SYNC_STATE' && event.data.payload) {
          setState((prev) => ({
            ...event.data.payload,
            lastCheckinDisplay: prev?.lastCheckinDisplay || null,
          }));
        } else if (event?.data?.type === 'SYNC') {
          const next = loadGymState();
          setState((prev) => ({
            ...next,
            lastCheckinDisplay: prev?.lastCheckinDisplay || null,
          }));
        }
      };
    }

    const jsoCheckinChannel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(CHECKIN_BROADCAST_CHANNEL)
        : null;
    const jsoCheckinAltChannel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(JSO_CHECKIN_CHANNEL_NAME)
        : null;

    // Sembrar lastShownEventId al montar sin disparar bienvenida fantasma de eventos previos
    if (!lastShownEventIdRef.current) {
      try {
        const prevDisplay = initialState?.lastCheckinDisplay;
        if (prevDisplay) {
          lastShownEventIdRef.current = String(
            prevDisplay.eventId ||
              prevDisplay.event_id ||
              prevDisplay.id ||
              prevDisplay.timestamp ||
              ''
          ).trim();
        }
        const savedLast =
          window.localStorage?.getItem(LAST_CHECKIN_STORAGE_KEY) ||
          window.localStorage?.getItem(JSO_CHECKIN_CHANNEL_NAME);
        if (savedLast) {
          const parsedLast = JSON.parse(savedLast);
          const seedId = String(
            parsedLast?.eventId ||
              parsedLast?.event_id ||
              parsedLast?.id ||
              parsedLast?.timestamp ||
              ''
          ).trim();
          if (seedId) {
            lastShownEventIdRef.current = seedId;
          }
        }
      } catch {
        // ignore storage seed errors
      }
    }

    const applyJsoCheckinEvent = (rawEvt, { source = 'bridge' } = {}) => {
      if (!registroActivo || !rawEvt || typeof rawEvt !== 'object') return;
      const nowMs = Date.now();
      const evtTs = Number(rawEvt.timestamp || rawEvt.created_at_ms) || 0;
      if (evtTs > 0 && nowMs - evtTs > 20000) {
        return;
      }
      const rawMemberId = String(rawEvt.memberId || rawEvt.member_id || rawEvt.member?.id || '').trim();
      const eventId = String(
        rawEvt.eventId ||
          rawEvt.event_id ||
          rawEvt.id ||
          rawEvt.checkinId ||
          (rawMemberId && evtTs ? `${rawMemberId}:${evtTs}` : '')
      ).trim();

      if (eventId && eventId === lastShownEventIdRef.current) {
        return;
      }
      if (
        source === 'supabase' &&
        rawMemberId &&
        lastShownMemberHitRef.current.memberId === rawMemberId &&
        nowMs - lastShownMemberHitRef.current.at < 4500
      ) {
        return;
      }

      const converted = convertJsoCheckinToDisplay({
        ...rawEvt,
        eventId: eventId || `evt-${nowMs}`,
        timestamp: evtTs || nowMs,
      });
      if (!converted) return;

      if (eventId) {
        lastShownEventIdRef.current = eventId;
      }
      if (rawMemberId) {
        lastShownMemberHitRef.current = { memberId: rawMemberId, at: nowMs };
      }

      if (converted.member) {
        const liveEntry = {
          id: eventId || `live-${rawMemberId || 'm'}-${evtTs || nowMs}`,
          memberId: converted.member.id || rawMemberId,
          memberNombre: converted.member.nombre || 'Socio',
          nombre: converted.member.nombre || 'Socio',
          allowed: Boolean(converted.allowed),
          timestamp: converted.timestamp || nowMs,
        };
        setLiveRecentCheckins((prev) => {
          const cleanPrev = Array.isArray(prev) ? prev : [];
          const withoutDup = cleanPrev.filter((item) => {
            if (liveEntry.id && item.id === liveEntry.id) return false;
            if (
              liveEntry.memberId &&
              item.memberId === liveEntry.memberId &&
              Math.abs((Number(liveEntry.timestamp) || 0) - (Number(item.timestamp) || 0)) < 3000
            ) {
              return false;
            }
            return true;
          });
          return [liveEntry, ...withoutDup].slice(0, 5);
        });
      }

      setState((prev) => ({
        ...prev,
        lastCheckinDisplay: converted,
      }));
    };

    const handleDirectWebViewMessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'FINGERPRINT_MATCH') {
        setStreamConnected(true);
        if (msg.matched && (msg.memberId || msg.member?.id)) {
          applyJsoCheckinEvent({
            ...msg,
            status: msg.active === false ? 'denied' : 'granted',
            motivo:
              msg.active === false
                ? 'Membresía vencida'
                : 'Acceso concedido · Puerta abierta',
            timestamp: Number(msg.timestamp) || Date.now(),
          });
        } else if (msg.matched === false) {
          applyJsoCheckinEvent({
            status: 'unknown',
            motivo: 'Huella nueva detectada · Pendiente de vinculación',
            timestamp: Number(msg.timestamp) || Date.now(),
          });
        }
      } else if (msg.type === 'CHECKIN_DISPLAY') {
        setStreamConnected(true);
        applyJsoCheckinEvent(msg);
      }
    };

    let webViewListenerBound = false;
    if (isNativeWebView2() && typeof window.chrome?.webview?.addEventListener === 'function') {
      try {
        window.chrome.webview.addEventListener('message', handleDirectWebViewMessage);
        webViewListenerBound = true;
      } catch {
        // ignore WebView2 attach error
      }
    }

    // Suscripción pasiva al puente local (localhost:5000 SSE/WS) sin inicializar el lector USB
    const unsubscribeBridge = subscribeBridgeEvents({
      onReconnectState: (online) => {
        if (online) setStreamConnected(true);
      },
      onStatus: (nativeSt) => {
        if (!nativeSt || typeof nativeSt !== 'object') return;
        setStreamConnected(true);
        setState((prev) => ({
          ...prev,
          gymConfig: {
            ...prev.gymConfig,
            usbReader: {
              ...(prev.gymConfig?.usbReader || {}),
              conectado: Boolean(
                nativeSt?.fingerprintConnected ?? nativeSt?.hardware?.lector?.connected
              ),
              puerto: nativeSt?.readerLabel || prev.gymConfig?.usbReader?.puerto || 'U.are.U 4500',
            },
            turnstileUsb: {
              ...(prev.gymConfig?.turnstileUsb || {}),
              conectado: Boolean(
                nativeSt?.turnstileConnected ?? nativeSt?.hardware?.torniquete?.connected
              ),
              puerto:
                nativeSt?.turnstilePort ||
                nativeSt?.hardware?.torniquete?.port ||
                prev.gymConfig?.turnstileUsb?.puerto ||
                'COM5',
            },
          },
        }));
      },
      onCheckinDisplay: (evt) => {
        setStreamConnected(true);
        applyJsoCheckinEvent(evt, { source: 'bridge' });
      },
      onFingerprintMatch: (evt) => {
        if (!evt || typeof evt !== 'object') return;
        setStreamConnected(true);
        if (evt.matched && (evt.memberId || evt.member?.id)) {
          applyJsoCheckinEvent(
            {
              ...evt,
              status: evt.allowed === false || evt.active === false ? 'denied' : 'granted',
              motivo:
                evt.allowed === false || evt.active === false
                  ? evt.reason || evt.motivo || 'Membresía vencida'
                  : evt.motivo || 'Acceso concedido · Puerta abierta',
              timestamp: Number(evt.timestamp) || Date.now(),
            },
            { source: 'bridge' }
          );
        }
      },
    });

    let supabaseCheckinsChannel = null;
    try {
      const supaClient = getSupabaseClient();
      const targetGymId = resolveCanonicalGymId(state?.gymConfig?.gym_id || 'default');
      if (supaClient) {
        supabaseCheckinsChannel = supaClient
          .channel(`jso-second-monitor-checkins-${targetGymId}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'checkins' },
            (payload) => {
              const row = payload?.new;
              if (!row) return;
              if (row.gym_id && targetGymId && row.gym_id !== targetGymId && targetGymId !== 'default') {
                return;
              }
              setStreamConnected(true);
              applyJsoCheckinEvent(
                {
                  eventId: row.id ? String(row.id) : '',
                  memberId: row.member_id || '',
                  nombre: row.member_name || row.member_nombre || 'Socio',
                  status: row.permitido === false ? 'denied' : 'granted',
                  motivo: row.motivo || 'Check-in confirmado en vivo',
                  timestamp: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
                },
                { source: 'supabase' }
              );
            }
          )
          .subscribe();
      }
    } catch {
      // ignore Realtime fallback error
    }

    if (jsoCheckinChannel) {
      jsoCheckinChannel.onmessage = (event) => {
        applyJsoCheckinEvent(event?.data);
      };
    }
    if (jsoCheckinAltChannel) {
      jsoCheckinAltChannel.onmessage = (event) => {
        applyJsoCheckinEvent(event?.data);
      };
    }

    const onStorage = (e) => {
      if (
        (e?.key === LAST_CHECKIN_STORAGE_KEY || e?.key === JSO_CHECKIN_CHANNEL_NAME) &&
        e.newValue
      ) {
        try {
          applyJsoCheckinEvent(JSON.parse(e.newValue));
          return;
        } catch {
          // ignore
        }
      }
      const next = loadGymState();
      setState((prev) => ({
        ...next,
        lastCheckinDisplay: prev?.lastCheckinDisplay || null,
      }));
    };
    window.addEventListener('storage', onStorage);

    const unsubscribeStream = subscribeAccessStream({
      onSnapshot: (snap) => {
        setStreamConnected(true);
        // Al reconectar/snapshot inicial, sembrar eventId sin pintar tarjeta vieja fantasma
        if (snap?.lastCheckinDisplay && !lastShownEventIdRef.current) {
          const snapEvtId = String(
            snap.lastCheckinDisplay.eventId ||
              snap.lastCheckinDisplay.event_id ||
              snap.lastCheckinDisplay.id ||
              snap.lastCheckinDisplay.timestamp ||
              ''
          ).trim();
          if (snapEvtId) {
            lastShownEventIdRef.current = snapEvtId;
          }
        }
        setState((prev) => ({
          ...prev,
          gymConfig: {
            ...prev.gymConfig,
            enGymAhora: snap?.enGymAhora ?? prev.gymConfig.enGymAhora,
            usbReader: snap?.usbReader || prev.gymConfig.usbReader,
            turnstileUsb: snap?.turnstileUsb || prev.gymConfig.turnstileUsb,
          },
          lastCheckinDisplay: prev?.lastCheckinDisplay || null,
        }));
      },
      onCheckin: (event) => {
        setStreamConnected(true);
        if (!registroActivo) return;
        const incomingDisplay = event?.display || null;
        if (incomingDisplay) {
          applyJsoCheckinEvent({
            ...incomingDisplay,
            eventId: event?.eventId || incomingDisplay.eventId || incomingDisplay.timestamp,
          });
        }
        setState((prev) => ({
          ...prev,
          gymConfig: {
            ...prev.gymConfig,
            enGymAhora: event?.enGymAhora ?? prev.gymConfig.enGymAhora,
          },
          checkins: Array.isArray(event?.checkins)
            ? event.checkins
            : event?.checkinEntry
            ? [event.checkinEntry, ...(prev.checkins || [])].slice(0, 40)
            : prev.checkins,
        }));
      },
      onMonitorStatus: (statusPayload) => {
        setStreamConnected(true);
        setState((prev) => ({
          ...prev,
          gymConfig: {
            ...prev.gymConfig,
            usbReader: statusPayload?.usbReader || prev.gymConfig.usbReader,
            turnstileUsb: statusPayload?.turnstileUsb || prev.gymConfig.turnstileUsb,
          },
        }));
      },
      onError: () => {
        setStreamConnected(false);
      },
    });

    const targetGymId = state?.gymConfig?.gym_id || 'default';
    let rouletteOverlayTimer = null;
    const unsubMonitorRoulettes = subscribeRealtimeStreakRoulettes(targetGymId, (payload) => {
      const row = payload?.new;
      if (!row) return;
      if (row.status === 'girando') {
        setLiveSpinRoulette(row);
        if (rouletteOverlayTimer) clearTimeout(rouletteOverlayTimer);
        rouletteOverlayTimer = setTimeout(() => {
          setLiveSpinRoulette(null);
        }, 12500);
      }
    });

    // El 2do Monitor es estrictamente pasivo (solo lectura en pantalla):
    // NO inicializa ni conecta el lector U.are.U 4500 para evitar Failed to start acquisition.
    return () => {
      if (rouletteOverlayTimer) clearTimeout(rouletteOverlayTimer);
      unsubMonitorRoulettes();
      if (channel) channel.close();
      if (jsoCheckinChannel) jsoCheckinChannel.close();
      if (jsoCheckinAltChannel) jsoCheckinAltChannel.close();
      if (webViewListenerBound && typeof window.chrome?.webview?.removeEventListener === 'function') {
        try {
          window.chrome.webview.removeEventListener('message', handleDirectWebViewMessage);
        } catch {}
      }
      if (supabaseCheckinsChannel) {
        try {
          getSupabaseClient()?.removeChannel?.(supabaseCheckinsChannel);
        } catch {}
      }
      window.removeEventListener('storage', onStorage);
      unsubscribeBridge();
      unsubscribeStream();
    };
  }, [registroActivo]);

  const m2 = useMemo(
    () => ({
      ...DEFAULT_MONITOR2_CONFIG,
      ...(state?.gymConfig?.monitor2Config || {}),
    }),
    [state?.gymConfig?.monitor2Config]
  );

  // Auto-clear welcome display back to standby after 5 seconds (or configured timeout)
  const displayTimestamp = state?.lastCheckinDisplay?.timestamp;
  useEffect(() => {
    const clearSecs = Number(m2.autoLimpiarSegundos) > 0 ? Number(m2.autoLimpiarSegundos) : 5;
    if (!displayTimestamp) return undefined;
    const timeoutId = setTimeout(() => {
      setState((prev) => ({
        ...prev,
        lastCheckinDisplay: null,
      }));
    }, clearSecs * 1000);
    return () => clearTimeout(timeoutId);
  }, [displayTimestamp, m2.autoLimpiarSegundos]);

  const handleQuickDoorOpen = async () => {
    if (doorBusy) return;
    setDoorBusy(true);
    setDoorFeedback('');
    const port = state?.gymConfig?.turnstileUsb?.puerto || 'COM18';
    const secs = Number(state?.gymConfig?.turnstileUsb?.ventanaSegundos) || 5;
    const baud = Number(state?.gymConfig?.turnstileUsb?.baudRate) || 9600;
    try {
      const res = await backendSync.openTurnstile(
        'manual',
        'Apertura desde 2do Monitor',
        secs,
        port,
        baud
      );
      if (res?.ok) {
        setDoorFeedback(`Pulso enviado (${res.puertoUsb || port} · ${secs}s)`);
      } else {
        onOpenTurnstile?.();
        setDoorFeedback(`Puerta abierta (${port})`);
      }
    } catch {
      onOpenTurnstile?.();
      setDoorFeedback(`Pulso local activado (${port})`);
    } finally {
      setDoorBusy(false);
      setTimeout(() => setDoorFeedback(''), 3000);
    }
  };

  const display = state?.lastCheckinDisplay || null;
  const rawMember = display?.member || null;
  const matchedMember = useMemo(() => {
    if (!rawMember) return null;
    if (rawMember.id) {
      const fromState = (state?.members || []).find((m) => m.id === rawMember.id);
      return fromState ? { ...fromState, ...rawMember } : rawMember;
    }
    return rawMember;
  }, [rawMember, state?.members]);

  const gymName = state?.gymConfig?.nombreGym || 'BLACK HORSE SPORT GYM';
  const usbConnected = Boolean(state?.gymConfig?.usbReader?.conectado);
  const turnstilePort = state?.gymConfig?.turnstileUsb?.puerto || 'COM18';

  const isDenied = Boolean(display && display.allowed === false);
  const isUnknownFingerprint = Boolean(isDenied && !matchedMember?.id);
  const adeudoMXN = Number(matchedMember?.adeudoMXN ?? rawMember?.adeudoMXN ?? 0) || 0;
  const fechaVencimiento = matchedMember?.fechaVencimiento || rawMember?.fechaVencimiento || '—';
  const isExpired =
    Boolean(isDenied && !isUnknownFingerprint) ||
    matchedMember?.estadoVencimiento === 'vencido' ||
    isDateExpired(fechaVencimiento);

  const nameParts = useMemo(() => {
    if (!display) {
      return { nombre: '', paterno: '', materno: '' };
    }
    if (isUnknownFingerprint) {
      return {
        nombre: matchedMember?.nombre || 'Huella no registrada',
        paterno: '',
        materno: '',
      };
    }
    return splitFullNameParts(matchedMember?.nombre || '');
  }, [display, isUnknownFingerprint, matchedMember?.nombre]);

  const todayKey = getWeekdayKey(now);

  // Full Monday-to-Sunday routine schedule personalized for the checked-in member
  const weeklyRoutineRows = useMemo(() => {
    const machines = state?.machines || [];
    const plantillasRutina = state?.gymConfig?.plantillasRutina;
    const coachNombre = state?.gymConfig?.coachPrincipal || 'Osvaldo Sánchez';
    const hasActiveMember = Boolean(matchedMember && !isUnknownFingerprint);

    return WEEKDAY_ORDER.map((dayKey) => {
      const dayLabel = WEEKDAY_LABELS[dayKey];
      const memberManualMatchesDay =
        hasActiveMember &&
        matchedMember?.rutinaManual &&
        Array.isArray(matchedMember.rutinaManual.bloques) &&
        matchedMember.rutinaManual.bloques.length > 0 &&
        matchedMember.rutinaManual.dayKey === dayKey;

      if (memberManualMatchesDay) {
        const resolvedManual = resolveManualCoachRoutine({
          manualRoutine: matchedMember.rutinaManual,
          machines,
          memberName: matchedMember.nombre,
          fallbackCoachNombre: coachNombre,
        });
        const exerciseNames = (resolvedManual?.exercises || []).map((ex) => ex.ejercicio);
        return {
          dayKey,
          dayLabel,
          isToday: dayKey === todayKey,
          focusLabel: matchedMember.rutinaManual.titulo || 'Rutina personalizada Coach',
          exerciseLine:
            exerciseNames.length > 0
              ? exerciseNames.join(', ')
              : 'Rutina asignada por coach.',
          sourceBadge: 'Coach',
        };
      }

      const generated = generateSmartRoutine({
        machines,
        timeSlot: 'pico',
        goal: matchedMember?.objetivo || 'Hipertrofia',
        level: matchedMember?.nivel || 'Intermedio',
        daysPerWeek: matchedMember?.diasSemana || 5,
        memberName: matchedMember?.nombre || 'Socio',
        sexo: matchedMember?.sexo || 'hombre',
        dayKey,
        plantillasRutina,
        memberSchedule: hasActiveMember ? matchedMember?.rutinaSemanal : undefined,
        coachNombre,
      });

      const exerciseNames = (generated?.exercises || []).map((ex) => ex.ejercicio);
      return {
        dayKey,
        dayLabel,
        isToday: dayKey === todayKey,
        focusLabel: generated?.dayContext?.focusLabel || 'Entrenamiento general',
        exerciseLine:
          exerciseNames.length > 0
            ? exerciseNames.join(', ')
            : 'Descanso activo / movilidad.',
        sourceBadge: hasActiveMember && matchedMember?.rutinaSemanal?.[dayKey] ? 'Personalizada' : null,
      };
    });
  }, [
    isUnknownFingerprint,
    matchedMember,
    state?.gymConfig?.coachPrincipal,
    state?.gymConfig?.plantillasRutina,
    state?.machines,
    todayKey,
  ]);

  const recentCheckins = useMemo(() => {
    const combined = [
      ...(Array.isArray(liveRecentCheckins) ? liveRecentCheckins : []),
      ...(Array.isArray(state?.checkins) ? state.checkins : []),
    ];
    const seenIds = new Set();
    const deduped = [];
    for (const item of combined) {
      if (!item) continue;
      const itemId = String(item.id || '').trim();
      if (itemId && seenIds.has(itemId)) continue;
      const itemMemberId = String(item.memberId || item.member_id || '').trim();
      const itemTs = Number(item.timestamp) || 0;
      const isNearDup = deduped.some((existing) => {
        if (!itemMemberId || !existing.memberId) return false;
        if (existing.memberId !== itemMemberId) return false;
        return Math.abs((Number(existing.timestamp) || 0) - itemTs) < 3000;
      });
      if (isNearDup) continue;
      if (itemId) seenIds.add(itemId);
      deduped.push(item);
      if (deduped.length >= 6) break;
    }
    return deduped;
  }, [liveRecentCheckins, state?.checkins]);

  const memberKeyDisplay = display
    ? matchedMember?.id || matchedMember?.pinPortal || '—'
    : '—';

  return (
    <div
      className="relative h-screen w-full overflow-hidden flex flex-col justify-between bg-[#E5E7EB] text-neutral-950 select-none"
      data-member-name={matchedMember?.nombre || ''}
    >
      {/* Optional subtle background layer configured in Settings */}
      {m2.imagenFondo ? (
        <div className="pointer-events-none absolute inset-0 z-0">
          <img
            src={m2.imagenFondo}
            alt="Fondo 2do Monitor"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor:
                m2.overlayTipo === 'claro'
                  ? `rgba(229, 231, 235, ${Math.min(0.95, Math.max(0.65, m2.overlayOpacidad ?? 0.85))})`
                  : `rgba(229, 231, 235, ${Math.min(0.95, Math.max(0.65, 1 - (m2.overlayOpacidad ?? 0.6) * 0.25))})`,
            }}
          />
        </div>
      ) : null}

      {/* Centered Framed Reception Card inside 100vh viewport */}
      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
        <div className="max-w-4xl w-full h-full max-h-[820px] mx-auto bg-white shadow-lg border border-gray-300 rounded-sm flex flex-col justify-between overflow-hidden">
          {/* 1. Encabezado superior (Fondo claro) */}
          <header className="shrink-0 bg-[#F3F4F6] border-b border-gray-300 px-5 sm:px-7 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-tight text-neutral-950 leading-none truncate">
                {gymName}
              </h1>
              <div className="mt-1.5 space-y-0.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wide text-neutral-500 leading-tight">
                <p className="truncate">{m2.ubicacion || 'LA NORIA TEHUANTEPEC'}</p>
                <p className="truncate">{m2.subtituloAutorizado || 'PERSONAL AUTORIZADO'}</p>
                <p className="truncate">{m2.subtituloBienvenida || 'BIENVENIDOS AL GYM DEL MOMENTO'}</p>
              </div>
            </div>

            <div
              className={`shrink-0 bg-black border border-neutral-800 rounded-sm flex items-center justify-center overflow-hidden shadow-sm ${
                m2.logoPosicion === 'grande' ? 'w-20 h-20 sm:w-24 sm:h-24' : 'w-18 h-18 sm:w-20 sm:h-20'
              }`}
            >
              {state?.gymConfig?.logoUrl ? (
                <img
                  src={state.gymConfig.logoUrl}
                  alt={gymName}
                  className="w-full h-full object-contain p-1.5"
                />
              ) : (
                <span className="text-lg sm:text-xl font-black tracking-tighter text-white">
                  {getGymInitials(gymName)}
                </span>
              )}
            </div>
          </header>

          {/* Inner Main Content inside Centered Frame */}
          <main className="flex-1 min-h-0 flex flex-col justify-between px-5 sm:px-7 py-3 gap-2.5 bg-[#FAFAFA]">
        {/* 2. Bloque de datos del socio */}
        <section className="shrink-0 space-y-2">
          {/* Status badge + Clave del socio top row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {!registroActivo ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold uppercase tracking-wide">
                  <PauseCircle className="w-3.5 h-3.5" />
                  Registro pausado
                </span>
              ) : isUnknownFingerprint ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-300 bg-red-50 text-red-700 text-xs font-bold uppercase tracking-wide">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  ACCESO DENEGADO · HUELLA NO REGISTRADA
                </span>
              ) : isDenied ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-300 bg-red-50 text-red-700 text-xs font-bold uppercase tracking-wide">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  ACCESO DENEGADO
                </span>
              ) : display?.allowed ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-bold uppercase tracking-wide">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  ACCESO CONCEDIDO
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-neutral-300 bg-white text-neutral-700 text-xs font-semibold">
                  <UserCheck className="w-3.5 h-3.5 text-neutral-600" />
                  En espera de huella · DigitalPersona U.are.U 4500
                </span>
              )}

              {display?.detalle && (
                <span className="text-xs font-medium text-neutral-600 truncate max-w-md">
                  {display.detalle}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs sm:text-sm font-bold text-neutral-800 whitespace-nowrap">
                Clave del socio
              </span>
              <div className="min-w-[110px] sm:min-w-[140px] bg-white border border-neutral-300 px-3 py-1 text-center font-mono text-sm font-bold text-neutral-950 rounded-sm">
                {memberKeyDisplay}
              </div>
            </div>
          </div>

          {/* Left: Nombre, Paterno, Materno rows | Right: Member Photo or Black Silhouette SVG */}
          <div className="grid grid-cols-12 gap-4 items-center">
            <div className="col-span-8 sm:col-span-9 space-y-1.5">
              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 sm:col-span-3 text-xs sm:text-sm font-bold text-neutral-900">
                  Nombre
                </label>
                <div className="col-span-8 sm:col-span-9 bg-white border border-neutral-300 px-3 py-1.5 text-sm sm:text-base font-semibold text-neutral-950 rounded-sm min-h-[34px] flex items-center truncate">
                  {display
                    ? nameParts.nombre || '—'
                    : 'Coloca tu huella en el lector...'}
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 sm:col-span-3 text-xs sm:text-sm font-bold text-neutral-900">
                  Paterno
                </label>
                <div className="col-span-8 sm:col-span-9 bg-white border border-neutral-300 px-3 py-1.5 text-sm sm:text-base font-semibold text-neutral-950 rounded-sm min-h-[34px] flex items-center truncate">
                  {display ? nameParts.paterno || '—' : '—'}
                </div>
              </div>

              <div className="grid grid-cols-12 items-center gap-2">
                <label className="col-span-4 sm:col-span-3 text-xs sm:text-sm font-bold text-neutral-900">
                  Materno
                </label>
                <div className="col-span-8 sm:col-span-9 bg-white border border-neutral-300 px-3 py-1.5 text-sm sm:text-base font-semibold text-neutral-950 rounded-sm min-h-[34px] flex items-center truncate">
                  {display ? nameParts.materno || '—' : '—'}
                </div>
              </div>
            </div>

            <div className="col-span-4 sm:col-span-3 flex justify-end">
              <div className="relative w-24 h-24 sm:w-28 sm:h-28 bg-white border border-neutral-300 p-1 rounded-sm overflow-hidden flex items-center justify-center shadow-xs">
                {matchedMember?.fotoUrl ? (
                  <img
                    src={matchedMember.fotoUrl}
                    alt={matchedMember.nombre || 'Foto de socio'}
                    className="w-full h-full object-cover"
                  />
                ) : display && !isUnknownFingerprint ? (
                  <div className="w-full h-full bg-neutral-950 text-white flex flex-col items-center justify-center gap-0.5 rounded-xs">
                    <span className="text-2xl sm:text-3xl font-black tracking-tight">
                      {getMemberInitials(matchedMember?.nombre || 'JS')}
                    </span>
                    <span className="sr-only">Silueta de socio</span>
                  </div>
                ) : (
                  <MemberSilhouetteSvg />
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Área Central de Rutina (Pestañas Rutina | Muestras) */}
        <section className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-end gap-1 shrink-0 -mb-px z-10">
            <button
              type="button"
              onClick={() => setActiveCenterTab('rutina')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-bold border rounded-t-sm transition-colors cursor-pointer ${
                activeCenterTab === 'rutina'
                  ? 'bg-white text-neutral-950 border-neutral-300 border-b-white'
                  : 'bg-neutral-200 text-neutral-600 border-neutral-300 hover:bg-neutral-100'
              }`}
            >
              Rutina
            </button>
            <button
              type="button"
              onClick={() => setActiveCenterTab('muestras')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-bold border rounded-t-sm transition-colors cursor-pointer ${
                activeCenterTab === 'muestras'
                  ? 'bg-white text-neutral-950 border-neutral-300 border-b-white'
                  : 'bg-neutral-200 text-neutral-600 border-neutral-300 hover:bg-neutral-100'
              }`}
            >
              Muestras
            </button>
          </div>

          <div className="flex-1 min-h-0 bg-white border border-neutral-300 rounded-b-sm rounded-tr-sm overflow-y-auto px-3.5 py-2.5 shadow-inner">
            {activeCenterTab === 'rutina' ? (
              <div className="divide-y divide-neutral-200">
                {weeklyRoutineRows.map((row) => (
                  <div
                    key={row.dayKey}
                    className={`py-1.5 px-2 flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2.5 text-xs sm:text-[13px] leading-snug ${
                      row.isToday
                        ? 'bg-neutral-100 border-l-4 border-l-neutral-950 font-semibold'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 shrink-0 sm:w-48">
                      <span className="font-bold text-neutral-950">{row.dayLabel}</span>
                      {row.isToday && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-neutral-950 text-white">
                          Hoy
                        </span>
                      )}
                      <span className="text-neutral-500 font-medium truncate">
                        — {row.focusLabel}
                      </span>
                    </div>
                    <p className="text-neutral-700 flex-1">
                      {row.exerciseLine}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="border border-neutral-200 bg-neutral-50 p-2.5 rounded-sm">
                    <p className="text-[11px] uppercase font-bold text-neutral-500">
                      Lector Biométrico USB
                    </p>
                    <p className="font-bold text-neutral-950 mt-0.5">
                      DigitalPersona U.are.U 4500
                    </p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      {usbConnected ? 'Conectado' : 'En espera'} · Stream:{' '}
                      {streamConnected ? 'Activo' : 'Local'}
                    </p>
                  </div>

                  <div className="border border-neutral-200 bg-neutral-50 p-2.5 rounded-sm">
                    <p className="text-[11px] uppercase font-bold text-neutral-500">
                      Muestra / Huella Asignada
                    </p>
                    <p className="font-mono font-bold text-neutral-950 mt-0.5">
                      {matchedMember?.huellaId || 'Sin muestra activa'}
                    </p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      Registro: {registroActivo ? 'Habilitado' : 'Pausado'}
                    </p>
                  </div>

                  <div className="border border-neutral-200 bg-neutral-50 p-2.5 rounded-sm">
                    <p className="text-[11px] uppercase font-bold text-neutral-500">
                      Perfil de Entrenamiento
                    </p>
                    <p className="font-bold text-neutral-950 mt-0.5">
                      {matchedMember?.objetivo || '—'} · {matchedMember?.nivel || '—'}
                    </p>
                    <p className="text-xs text-neutral-600 mt-0.5">
                      {matchedMember?.mesesEnGym ?? 0} meses en el gym
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] uppercase font-bold text-neutral-500 mb-1.5">
                    Últimas lecturas registradas
                  </p>
                  {recentCheckins.length === 0 ? (
                    <p className="text-xs text-neutral-500">
                      Aún no hay lecturas recientes en esta sesión.
                    </p>
                  ) : (
                    <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-sm">
                      {recentCheckins.map((c, idx) => (
                        <div
                          key={c.id || idx}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-semibold text-neutral-900 truncate">
                            {c.memberNombre || c.nombre || 'Lectura biométrica'}
                          </span>
                          <span className="font-mono text-neutral-500 shrink-0">
                            {c.timestamp
                              ? new Date(c.timestamp).toLocaleTimeString('es-MX', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. Pie del bloque de socio (Vencimiento + Racha + Días vigentes + Adeudo) */}
        <section className="shrink-0 flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-baseline gap-2">
              <span className="text-lg sm:text-2xl font-extrabold text-neutral-900 tracking-tight">
                Vencimiento:
              </span>
              <span
                className={`text-xl sm:text-2xl font-black font-mono tracking-tight ${
                  !display
                    ? 'text-neutral-600'
                    : isExpired || isDenied
                    ? 'text-red-600'
                    : 'text-emerald-700'
                }`}
              >
                {fechaVencimiento}
              </span>
            </div>
            {display && !isUnknownFingerprint && (
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-bold text-neutral-900 font-mono">
                  Racha: {Number(matchedMember?.streak ?? matchedMember?.rachaActual ?? 0) || 0}d
                </span>
                <span className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-900 font-mono">
                  Vigentes: {Math.max(0, Number(matchedMember?.diasRestantes ?? diffDaysFromToday(fechaVencimiento) ?? 0) || 0)}d
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <span className="text-sm sm:text-base font-bold text-neutral-900">
              Adeudo
            </span>
            <div
              className={`min-w-[120px] sm:min-w-[140px] bg-white border border-neutral-300 px-3 py-1 text-right font-mono text-base sm:text-lg font-black rounded-sm ${
                adeudoMXN > 0 ? 'text-red-600' : 'text-neutral-950'
              }`}
            >
              ${adeudoMXN.toFixed(2)}
            </div>
          </div>
        </section>
      </main>
        </div>
      </div>

      {/* Subtle transient feedback pill for quick turnstile open */}
      {doorFeedback && (
        <div className="fixed bottom-20 right-6 z-30 rounded-lg bg-emerald-600 text-white px-3.5 py-2 text-xs font-bold shadow-lg">
          {doorFeedback}
        </div>
      )}

      {/* Compact inline modal overlay for Membresías or Información */}
      {activeModal && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-neutral-300 rounded-lg shadow-xl overflow-hidden text-neutral-950">
            <div className="bg-black text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                {activeModal === 'membresias' ? (
                  <>
                    <Ticket className="w-4 h-4" />
                    Membresías y Vigencia
                  </>
                ) : (
                  <>
                    <Info className="w-4 h-4" />
                    Información del Sistema
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-neutral-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-sm">
              {activeModal === 'membresias' ? (
                <>
                  {matchedMember?.id ? (
                    <div className="rounded border border-neutral-200 bg-neutral-50 p-3 space-y-1">
                      <p className="font-bold text-neutral-950">{matchedMember.nombre}</p>
                      <p className="text-xs text-neutral-600">
                        Plan: <span className="font-semibold">{matchedMember.tipoCuota || 'Mensualidad'}</span> ·
                        Vencimiento:{' '}
                        <span className="font-mono font-bold">{fechaVencimiento}</span>
                      </p>
                      <p className="text-xs text-neutral-600">
                        Adeudo actual:{' '}
                        <span className="font-mono font-bold">${adeudoMXN.toFixed(2)}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-600">
                      No hay un socio seleccionado en pantalla. Tarifas vigentes del gimnasio:
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="border border-neutral-200 rounded p-2">
                      <p className="text-[11px] font-semibold text-neutral-500">Mensualidad</p>
                      <p className="font-mono font-bold text-neutral-950">
                        ${state?.gymConfig?.preciosPlanes?.Mensualidad ?? 750}
                      </p>
                    </div>
                    <div className="border border-neutral-200 rounded p-2">
                      <p className="text-[11px] font-semibold text-neutral-500">Semana</p>
                      <p className="font-mono font-bold text-neutral-950">
                        ${state?.gymConfig?.preciosPlanes?.Semana ?? 260}
                      </p>
                    </div>
                    <div className="border border-neutral-200 rounded p-2">
                      <p className="text-[11px] font-semibold text-neutral-500">Visita</p>
                      <p className="font-mono font-bold text-neutral-950">
                        ${state?.gymConfig?.preciosPlanes?.Visita ?? 90}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2 text-xs text-neutral-700">
                  <p>
                    <span className="font-bold text-neutral-950">Gimnasio:</span> {gymName}
                  </p>
                  <p>
                    <span className="font-bold text-neutral-950">Horario:</span>{' '}
                    {state?.gymConfig?.horarioOperacion?.apertura || '06:00'} –{' '}
                    {state?.gymConfig?.horarioOperacion?.cierre || '22:00'} hrs
                  </p>
                  <p>
                    <span className="font-bold text-neutral-950">Aforo actual:</span>{' '}
                    {state?.gymConfig?.enGymAhora ?? 0} /{' '}
                    {state?.gymConfig?.capacidadMaxima ?? 120} personas
                  </p>
                  <p>
                    <span className="font-bold text-neutral-950">Lector USB:</span> DigitalPersona U.are.U 4500 (
                    {usbConnected ? 'Conectado' : 'En espera'})
                  </p>
                  <p>
                    <span className="font-bold text-neutral-950">Torniquete:</span> Puerto {turnstilePort}
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                {onOpenTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      onOpenTab(activeModal === 'membresias' ? 'caja' : 'ajustes');
                      onExitMonitor?.();
                    }}
                    className="px-3 py-1.5 text-xs font-bold rounded border border-neutral-300 hover:bg-neutral-100 cursor-pointer"
                  >
                    Ir a recepción
                  </button>
                )}
                {!onOpenTab && onExitMonitor && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      onExitMonitor();
                    }}
                    className="px-3 py-1.5 text-xs font-bold rounded border border-neutral-300 hover:bg-neutral-100 cursor-pointer"
                  >
                    Salir del 2do Monitor
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-3 py-1.5 text-xs font-bold rounded bg-black text-white hover:bg-neutral-800 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {liveSpinRoulette && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ruleta de Racha en Vivo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-8"
        >
          <div className="w-full max-w-2xl">
            <StreakRouletteWidget
              activeRoulette={liveSpinRoulette}
              eligibleParticipants={
                Array.isArray(liveSpinRoulette.participants) ? liveSpinRoulette.participants : []
              }
              compactForMonitor
              showNextPreview={false}
            />
          </div>
        </div>
      )}

      {/* Código QR fijo visible en esquina para check-in desde /mi-gym */}
      <MonitorCheckinQrBadge slug={state?.gymConfig?.slug} />

      {/* 5. Barra inferior negra fija a lo ancho (Kiosko recepción) */}
      <footer className="relative z-10 w-full shrink-0 bg-black text-white px-5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Izquierda: Arriba botón discreto Desactivar registro | Abajo fecha completa en vivo */}
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={() => setRegistroActivo((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors cursor-pointer ${
              registroActivo
                ? 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white hover:border-neutral-500'
                : 'border-amber-500 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30'
            }`}
          >
            {registroActivo ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                Desactivar registro
              </>
            ) : (
              <>
                <PlayCircle className="w-3.5 h-3.5" />
                Activar registro
              </>
            )}
          </button>

          <p className="text-xs sm:text-sm font-medium text-neutral-300 capitalize">
            {formatFullSpanishDate(now)}
          </p>
        </div>

        {/* Derecha: Arriba botones Membresías, Información, Abrir puerta | Abajo reloj digital 12h */}
        <div className="flex flex-col items-end gap-1 ml-auto">
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => setActiveModal('membresias')}
              className="px-3 py-1 rounded text-xs font-bold border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800 hover:text-white transition-colors cursor-pointer"
            >
              Membresías
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('informacion')}
              className="px-3 py-1 rounded text-xs font-bold border border-neutral-700 bg-neutral-900 text-neutral-200 hover:bg-neutral-800 hover:text-white transition-colors cursor-pointer"
            >
              Información
            </button>
            <button
              type="button"
              onClick={handleQuickDoorOpen}
              disabled={doorBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white transition-colors cursor-pointer shadow-sm"
            >
              <DoorOpen className="w-3.5 h-3.5" />
              {doorBusy ? 'Abriendo...' : 'Abrir puerta'}
            </button>
          </div>

          <p className="text-base sm:text-xl font-mono font-bold tracking-wider text-white tabular-nums leading-tight">
            {formatDigitalClock12h(now)}
          </p>
        </div>
      </footer>
    </div>
  );
}

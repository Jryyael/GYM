import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  DoorOpen,
  Fingerprint,
  Info,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  Ticket,
  X,
} from 'lucide-react';
import { PUBLIC_MEMBER_PORTAL_URL, loadGymState } from '../utils/storage.js';
import { buildGymTenantLinks } from '../utils/tenantRouting';
import { diffDaysFromToday, getLocalDateString, getMexicoDateString } from '../utils/memberEnrich.js';
import { DEFAULT_MONITOR2_CONFIG } from '../utils/theme.js';
import { backendSync, subscribeAccessStream } from '../services/apiClient.js';
import {
  fetchGymBrandingFromCloud,
  getSupabaseClient,
  loadCachedGymBranding,
  resolveCanonicalGymId,
  subscribeRealtimeStreakRoulettes,
} from '../services/syncEngine';
import BlackHorseLogo from './BlackHorseLogo';
import StreakRouletteWidget from './StreakRouletteWidget';
import {
  CHECKIN_BROADCAST_CHANNEL,
  JSO_CHECKIN_CHANNEL_NAME,
  LAST_CHECKIN_STORAGE_KEY,
  isNativeWebView2,
  openBridgeGate,
  openBridgeTurnstile,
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

const EXPIRY_MONTHS_ES = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

function getMexicoTodayIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return getLocalDateString();
  }
}

function extractExpiryIsoDate(rawVal) {
  if (!rawVal) return '';
  const str = String(rawVal).trim();
  if (!str || str === '—' || str === '-') return '';
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

function addDaysToIsoDate(baseIso, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(baseIso || ''))) return '';
  const delta = Math.round(Number(days) || 0);
  const dt = new Date(`${baseIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function formatExpiryDateUpper(rawVal) {
  const iso = extractExpiryIsoDate(rawVal);
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${String(d).padStart(2, '0')} ${EXPIRY_MONTHS_ES[m - 1]} ${y}`;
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
  const rawExp =
    rawM?.fechaVencimiento ||
    rawM?.fecha_vencimiento ||
    rawM?.expires_at ||
    rawM?.expiry_date ||
    evt.fechaVencimiento ||
    evt.fecha_vencimiento ||
    evt.expires_at ||
    evt.expiry_date ||
    '';
  let expDate = extractExpiryIsoDate(rawExp);
  const rawEvtDays =
    typeof evt.diasRestantes === 'number'
      ? evt.diasRestantes
      : typeof rawM?.diasRestantes === 'number'
      ? rawM.diasRestantes
      : null;
  if (!expDate && rawEvtDays !== null && rawEvtDays > 0) {
    expDate = addDaysToIsoDate(getMexicoTodayIso(), rawEvtDays);
  }
  const computedRemaining = expDate ? diffDaysFromToday(expDate) : null;
  return {
    allowed: status === 'granted' || evt.matched === true,
    detalle: evt.motivo || (status === 'denied' ? 'Membresía vencida' : 'Acceso concedido'),
    member: {
      id: evt.memberId || rawM?.id || '',
      nombre: evt.nombre || evt.memberName || rawM?.name || rawM?.nombre || 'Socio',
      fotoUrl: evt.foto || rawM?.fotoUrl || rawM?.photo_url || '',
      tarifaHabitual: evt.plan || rawM?.plan || 'Mensualidad',
      fechaVencimiento: expDate,
      expires_at: expDate,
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

function formatMastheadDateUpper(date) {
  try {
    const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'long' }).format(date);
    const day = new Intl.DateTimeFormat('es-MX', { day: '2-digit' }).format(date);
    const monthRaw = new Intl.DateTimeFormat('es-MX', { month: 'short' })
      .format(date)
      .replace(/\./g, '');
    const year = date.getFullYear();
    return `${weekday} ${day} ${monthRaw} ${year}`.toUpperCase();
  } catch {
    return date.toLocaleDateString('es-MX').toUpperCase();
  }
}

function formatMastheadClock12h(date) {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(date)
      .toUpperCase();
  } catch {
    return date.toLocaleTimeString('es-MX');
  }
}

function isDateExpired(fechaStr) {
  const iso = extractExpiryIsoDate(fechaStr);
  if (!iso) return false;
  return iso < getMexicoTodayIso();
}

function MemberSilhouetteSvg() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-label="Silueta de socio"
      className="w-full h-full bg-zinc-100"
    >
      <circle cx="60" cy="40" r="22" fill="#09090B" />
      <path
        d="M22 108 C22 80, 40 68, 60 68 C80 68, 98 80, 98 108 Z"
        fill="#09090B"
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
      width: 240,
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

  return (
    <div
      aria-label="Código QR de Check-in del Gimnasio"
      className="relative bg-white p-5 rounded-2xl shadow-2xl"
    >
      <span className="pointer-events-none absolute -top-1.5 -left-1.5 w-6 h-6 border-t-4 border-l-4 border-[#E10600] rounded-tl-lg" />
      <span className="pointer-events-none absolute -top-1.5 -right-1.5 w-6 h-6 border-t-4 border-r-4 border-[#E10600] rounded-tr-lg" />
      <span className="pointer-events-none absolute -bottom-1.5 -left-1.5 w-6 h-6 border-b-4 border-l-4 border-[#E10600] rounded-bl-lg" />
      <span className="pointer-events-none absolute -bottom-1.5 -right-1.5 w-6 h-6 border-b-4 border-r-4 border-[#E10600] rounded-br-lg" />
      {svgMarkup ? (
        <div
          className="w-48 h-48 xl:w-56 xl:h-56 [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <div className="w-48 h-48 xl:w-56 xl:h-56 flex items-center justify-center text-xs font-bold text-zinc-400">
          QR /mi-gym
        </div>
      )}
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
    if (!init) return init;
    const savedDisplay = init.lastCheckinDisplay || null;
    const todayMx = getMexicoDateString();
    const dispTs = savedDisplay?.timestamp || savedDisplay?.created_at || 0;
    const dispIso = dispTs ? getMexicoDateString(dispTs) : '';
    const keepTodayDisplay = Boolean(savedDisplay && dispIso && dispIso === todayMx);
    return {
      ...init,
      lastCheckinDisplay: keepTodayDisplay ? savedDisplay : null,
    };
  });
  const monitorGymId = resolveCanonicalGymId(state?.gymConfig?.gym_id || 'default');
  const [cloudBranding, setCloudBranding] = useState(
    () => loadCachedGymBranding(monitorGymId) || null
  );
  const lastShownEventIdRef = useRef('');
  const lastShownMemberHitRef = useRef({ memberId: '', at: 0 });
  const lastShownTimestampRef = useRef(Number(state?.lastCheckinDisplay?.timestamp) || 0);
  const [, setStreamConnected] = useState(false);
  const [registroActivo, setRegistroActivo] = useState(true);
  const [activeModal, setActiveModal] = useState(null); // null | 'membresias' | 'informacion'
  const [doorBusy, setDoorBusy] = useState(false);
  const [doorFeedback, setDoorFeedback] = useState('');
  const [liveSpinRoulette, setLiveSpinRoulette] = useState(null);
  const [, setLiveRecentCheckins] = useState([]);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let active = true;
    const cached = loadCachedGymBranding(monitorGymId);
    if (cached) {
      setCloudBranding(cached);
    }
    fetchGymBrandingFromCloud(monitorGymId)
      .then((res) => {
        if (!active || !res?.branding) return;
        if (res.ok || res.branding.logo_url || res.branding.logo_mobile_url) {
          setCloudBranding(res.branding);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [monitorGymId]);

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
      const todayMx = getMexicoDateString();
      if (evtTs > 0) {
        const evtIso = getMexicoDateString(evtTs);
        if (evtIso && evtIso !== todayMx) {
          return;
        }
        if (lastShownTimestampRef.current > 0 && evtTs < lastShownTimestampRef.current) {
          return;
        }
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
      lastShownTimestampRef.current = Math.max(
        lastShownTimestampRef.current,
        Number(converted.timestamp) || evtTs || nowMs
      );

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
      const normalizeMonitorGym = (rawId) => {
        const canonical = resolveCanonicalGymId(rawId);
        return canonical === 'black-horse' ? 'default' : canonical;
      };
      const targetGymId = normalizeMonitorGym(state?.gymConfig?.gym_id || 'default');
      if (supaClient) {
        supabaseCheckinsChannel = supaClient
          .channel(`jso-second-monitor-checkins-${targetGymId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'checkins',
              filter: `gym_id=eq.${targetGymId}`,
            },
            (payload) => {
              const row = payload?.new;
              if (!row) return;
              const rowGym = row.gym_id ? normalizeMonitorGym(row.gym_id) : '';
              if (!rowGym || rowGym !== targetGymId) {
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

  // Auto-clear welcome display only when autoLimpiarSegundos > 0 (0 = keep until next checkin)
  const displayTimestamp = state?.lastCheckinDisplay?.timestamp;
  useEffect(() => {
    const clearSecs = Number(m2.autoLimpiarSegundos) > 0 ? Number(m2.autoLimpiarSegundos) : 0;
    if (!displayTimestamp || clearSecs <= 0) return undefined;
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
    const port = state?.gymConfig?.turnstileUsb?.puerto || 'AUTO';
    const secs = Number(state?.gymConfig?.turnstileUsb?.ventanaSegundos) || 5;
    const baud = Number(state?.gymConfig?.turnstileUsb?.baudRate) || 9600;
    const pulseMs = Math.max(350, secs * 1000);
    try {
      const bridgeRes = await openBridgeTurnstile({
        port,
        baudRate: baud,
        pulseMs,
        reason: 'second_monitor_manual',
      });
      if (bridgeRes?.ok) {
        setDoorFeedback(`Puerta abierta (${bridgeRes.port || port} · ${secs}s) ✓`);
        return;
      }
      const gateRes = await openBridgeGate({
        port,
        baudRate: baud,
        pulseMs,
        reason: 'second_monitor_manual',
      });
      if (gateRes?.ok) {
        setDoorFeedback(`Puerta abierta (${gateRes.port || port} · ${secs}s) ✓`);
        return;
      }
      const res = await backendSync
        .openTurnstile('manual', 'Apertura desde 2do Monitor', secs, port, baud)
        .catch(() => null);
      if (res?.ok) {
        setDoorFeedback(`Pulso enviado (${res.puertoUsb || port} · ${secs}s) ✓`);
        return;
      }
      onOpenTurnstile?.();
      setDoorFeedback(
        bridgeRes?.unreachable || gateRes?.unreachable
          ? 'Puente desconectado · Abre la app de recepción en Windows'
          : bridgeRes?.error || gateRes?.error || `No se pudo abrir puerta (${port})`
      );
    } catch {
      onOpenTurnstile?.();
      setDoorFeedback('Puente desconectado · Abre la app de recepción en Windows');
    } finally {
      setDoorBusy(false);
      setTimeout(() => setDoorFeedback(''), 3500);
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
  const desktopLogoUrl =
    cloudBranding?.logo_url ||
    state?.gymConfig?.logoUrl ||
    cloudBranding?.logo_mobile_url ||
    state?.gymConfig?.logoMobileUrl ||
    '';
  const usbConnected = Boolean(state?.gymConfig?.usbReader?.conectado);
  const turnstilePort = state?.gymConfig?.turnstileUsb?.puerto || 'COM18';

  const isDenied = Boolean(display && display.allowed === false);
  const isUnknownFingerprint = Boolean(isDenied && !matchedMember?.id);
  const adeudoMXN = Number(matchedMember?.adeudoMXN ?? rawMember?.adeudoMXN ?? 0) || 0;
  const rawExpiryCandidate =
    matchedMember?.fechaVencimiento ||
    matchedMember?.fecha_vencimiento ||
    matchedMember?.expires_at ||
    matchedMember?.expiry_date ||
    rawMember?.fechaVencimiento ||
    rawMember?.fecha_vencimiento ||
    rawMember?.expires_at ||
    rawMember?.expiry_date ||
    display?.fechaVencimiento ||
    display?.fecha_vencimiento ||
    display?.expires_at ||
    '';
  const explicitRemainingDays =
    matchedMember?.diasRestantes ?? rawMember?.diasRestantes ?? display?.diasRestantes;
  let fechaVencimientoIso = extractExpiryIsoDate(rawExpiryCandidate);
  if (!fechaVencimientoIso && Number(explicitRemainingDays) > 0) {
    fechaVencimientoIso = addDaysToIsoDate(getMexicoTodayIso(), Number(explicitRemainingDays));
  }
  const fechaVencimiento = formatExpiryDateUpper(fechaVencimientoIso);
  const isExpired =
    Boolean(isDenied && !isUnknownFingerprint) ||
    matchedMember?.estadoVencimiento === 'vencido' ||
    isDateExpired(fechaVencimientoIso);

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

  const todayRow = weeklyRoutineRows.find((r) => r.isToday) || weeklyRoutineRows[0] || null;
  const todayExercises = useMemo(
    () =>
      String(todayRow?.exerciseLine || '')
        .split(/\s*,\s*/)
        .map((s) => s.trim())
        .filter((s) => s && !/^descanso activo/i.test(s))
        .slice(0, 4),
    [todayRow?.exerciseLine]
  );

  const enGymAhora = Math.max(0, Number(state?.gymConfig?.enGymAhora ?? 0) || 0);
  const capacidadMaxima = Math.max(1, Number(state?.gymConfig?.capacidadMaxima ?? 120) || 120);
  const filledSegments = Math.min(
    12,
    Math.max(0, Math.round((enGymAhora / capacidadMaxima) * 12))
  );

  const computedDaysFromIso = fechaVencimientoIso
    ? diffDaysFromToday(fechaVencimientoIso)
    : null;
  const diasRestantes = Math.max(
    0,
    Number(
      (typeof explicitRemainingDays === 'number' && explicitRemainingDays > 0
        ? explicitRemainingDays
        : computedDaysFromIso ?? explicitRemainingDays) ?? 0
    ) || 0
  );
  const streakDays = Number(matchedMember?.streak ?? matchedMember?.rachaActual ?? 0) || 0;
  const isExpiringSoon = !isDenied && !isExpired && !isUnknownFingerprint && diasRestantes <= 3;
  const primerNombre = isUnknownFingerprint
    ? ''
    : String(nameParts.nombre || matchedMember?.nombre || 'Socio')
        .trim()
        .split(/\s+/)[0] || 'Socio';
  const planLabel =
    matchedMember?.tarifaHabitual || matchedMember?.tipoCuota || 'Mensualidad';

  const semaphoreFrameBorder = isDenied || isExpired
    ? 'border-[#E10600]'
    : isExpiringSoon
    ? 'border-[#F59E0B]'
    : 'border-[#10B981]';
  const semaphorePanelBorderL = isDenied || isExpired
    ? 'border-l-[#E10600]'
    : isExpiringSoon
    ? 'border-l-[#F59E0B]'
    : 'border-l-[#10B981]';

  return (
    <div
      className="relative h-screen w-screen overflow-hidden flex flex-col bg-white text-[#09090B] select-none"
      data-member-name={matchedMember?.nombre || ''}
    >
      {/* Masthead superior en 3 columnas */}
      <header className="shrink-0 bg-white border-b border-zinc-200 px-6 xl:px-8 py-4 grid grid-cols-3 items-center gap-4">
        {/* Izquierda: Aforo en Vivo */}
        <div className="bg-zinc-50 border border-zinc-200/80 rounded-xl px-4 py-2.5 w-fit">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
              AFORO EN VIVO
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl xl:text-3xl font-black tracking-tight tabular-nums text-[#09090B] leading-none">
              {enGymAhora} / {capacidadMaxima}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              SOCIOS EN PISO
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1">
            {Array.from({ length: 12 }).map((_, idx) => (
              <span
                key={`cap-seg-${idx}`}
                className={`h-1.5 w-3.5 rounded-xs transition-colors ${
                  idx < filledSegments ? 'bg-[#10B981]' : 'bg-zinc-200'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Centro: Marca Protagonista */}
        <div className="flex flex-col items-center justify-center text-center min-w-0">
          {desktopLogoUrl ? (
            <img
              src={desktopLogoUrl}
              alt={gymName}
              className="h-14 xl:h-16 w-auto max-w-[340px] object-contain"
            />
          ) : (
            <BlackHorseLogo
              variant="horizontal"
              brandName={gymName}
              slogan={cloudBranding?.tagline || state?.gymConfig?.eslogan || ''}
              lightText={false}
              primaryColor={
                cloudBranding?.primary_color || state?.gymConfig?.brandPrimary || '#E10600'
              }
              accentColor={
                cloudBranding?.accent_color || state?.gymConfig?.brandAccent || '#E10600'
              }
              size="lg"
            />
          )}
        </div>

        {/* Derecha: Reloj y Fecha */}
        <div className="text-right flex flex-col items-end justify-center">
          <p className="text-3xl xl:text-4xl font-black tabular-nums tracking-tight text-[#09090B] leading-none">
            {formatMastheadClock12h(now)}
          </p>
          <p className="mt-1.5 text-xs font-bold uppercase tracking-widest text-zinc-500">
            {formatMastheadDateUpper(now)}
          </p>
        </div>
      </header>

      {/* Cuerpo principal asimétrico */}
      <div className="flex-1 grid grid-cols-12 min-h-0">
        {/* Columna izquierda: Canvas blanco luminoso */}
        <main className="col-span-8 xl:col-span-9 bg-white flex flex-col justify-between p-6 xl:p-8 min-h-0">
          {!display ? (
            /* Estado en espera (Idle) */
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <div className="relative flex items-center justify-center mb-6">
                <span
                  className={`absolute h-36 w-36 rounded-full animate-ping opacity-20 ${
                    registroActivo ? 'bg-[#E10600]' : 'bg-[#F59E0B]'
                  }`}
                />
                <div
                  className={`relative h-32 w-32 rounded-full border-2 flex items-center justify-center shadow-sm ${
                    registroActivo
                      ? 'border-[#E10600]/30 bg-red-50/70 text-[#E10600]'
                      : 'border-amber-300 bg-amber-50 text-[#F59E0B]'
                  }`}
                >
                  {registroActivo ? (
                    <Fingerprint className="h-16 w-16 animate-pulse" />
                  ) : (
                    <PauseCircle className="h-16 w-16 animate-pulse" />
                  )}
                </div>
              </div>
              <h2 className="text-4xl xl:text-5xl font-black tracking-tight uppercase text-[#09090B]">
                {registroActivo ? 'COLOCA TU HUELLA PARA INGRESAR' : 'REGISTRO PAUSADO'}
              </h2>
              <p className="mt-3 text-sm font-semibold uppercase tracking-widest text-zinc-500">
                {registroActivo
                  ? m2.subtituloAutorizado || 'ACCESO BIOMÉTRICO AUTOMÁTICO'
                  : 'ACTIVA EL REGISTRO PARA REANUDAR LECTURAS EN PANTALLA'}
              </p>
            </div>
          ) : (
            /* Estado activo con socio / lectura */
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-6">
              {/* Fila superior: Foto + Identidad + Bloque de Vencimiento */}
              <div className="flex items-start gap-6 xl:gap-8 min-w-0">
                {/* Foto vertical con marco de esquinas técnicas */}
                <div className="shrink-0 space-y-2">
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider ${
                      isDenied
                        ? 'bg-red-50 text-[#E10600] border border-red-200'
                        : 'bg-emerald-50 text-[#10B981] border border-emerald-200'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isDenied ? 'bg-[#E10600]' : 'bg-[#10B981]'
                      }`}
                    />
                    <span>{isDenied ? 'ACCESO DENEGADO' : 'ACCESO PERMITIDO'}</span>
                  </div>

                  <div className="relative p-1.5">
                    <span
                      className={`pointer-events-none absolute top-0 left-0 w-5 h-5 border-t-4 border-l-4 rounded-tl-md ${semaphoreFrameBorder}`}
                    />
                    <span
                      className={`pointer-events-none absolute top-0 right-0 w-5 h-5 border-t-4 border-r-4 rounded-tr-md ${semaphoreFrameBorder}`}
                    />
                    <span
                      className={`pointer-events-none absolute bottom-0 left-0 w-5 h-5 border-b-4 border-l-4 rounded-bl-md ${semaphoreFrameBorder}`}
                    />
                    <span
                      className={`pointer-events-none absolute bottom-0 right-0 w-5 h-5 border-b-4 border-r-4 rounded-br-md ${semaphoreFrameBorder}`}
                    />
                    <div className="w-44 h-52 xl:w-52 xl:h-60 rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200 shadow-sm flex items-center justify-center">
                      {matchedMember?.fotoUrl ? (
                        <img
                          src={matchedMember.fotoUrl}
                          alt={matchedMember.nombre || 'Foto de socio'}
                          className="w-full h-full object-cover"
                        />
                      ) : display && !isUnknownFingerprint ? (
                        <div className="w-full h-full bg-[#09090B] text-white flex items-center justify-center">
                          <span className="text-5xl font-black tracking-tight">
                            {getMemberInitials(matchedMember?.nombre || 'JS')}
                          </span>
                        </div>
                      ) : (
                        <MemberSilhouetteSvg />
                      )}
                    </div>
                  </div>
                </div>

                {/* Identidad + Vencimiento destacado */}
                <div className="flex-1 min-w-0 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2
                      className={`text-3xl xl:text-5xl font-black tracking-tight uppercase leading-none ${
                        isDenied || isUnknownFingerprint ? 'text-[#E10600]' : 'text-[#09090B]'
                      }`}
                    >
                      {isUnknownFingerprint
                        ? 'HUELLA NO RECONOCIDA'
                        : isDenied
                        ? '¡ACCESO DENEGADO!'
                        : `BIENVENIDO, ${primerNombre.toUpperCase()}!`}
                    </h2>
                    {streakDays > 0 && !isUnknownFingerprint && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#E10600] to-amber-500 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-white shadow-sm">
                        🔥 {streakDays} DÍAS RACHA
                      </span>
                    )}
                  </div>

                  {!isUnknownFingerprint && matchedMember?.nombre && (
                    <p className="text-sm font-bold uppercase tracking-wider text-zinc-500 truncate">
                      {matchedMember.nombre}
                    </p>
                  )}

                  {/* Bloque Destacado de Vencimiento */}
                  <div
                    className={`bg-[#F4F6F8] border border-zinc-200/80 border-l-4 ${semaphorePanelBorderL} rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-center`}
                  >
                    <div className="md:col-span-1 space-y-1.5">
                      <span className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                        VENCIMIENTO
                      </span>
                      <div className="text-2xl xl:text-3xl font-black font-mono tracking-tight text-[#09090B] leading-none">
                        {fechaVencimiento}
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider ${
                          isExpired || isDenied
                            ? 'bg-[#E10600] text-white'
                            : isExpiringSoon
                            ? 'bg-[#F59E0B] text-white'
                            : 'bg-[#10B981] text-white'
                        }`}
                      >
                        {isExpired || isDenied
                          ? 'VENCIDA'
                          : `${diasRestantes} DÍAS RESTANTES`}
                      </span>
                    </div>

                    <div className="space-y-1 border-t md:border-t-0 md:border-l border-zinc-200 pt-3 md:pt-0 md:pl-4">
                      <span className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                        TIPO DE PLAN
                      </span>
                      <div className="text-xl xl:text-2xl font-black text-[#09090B] truncate">
                        {planLabel}
                      </div>
                    </div>

                    <div className="space-y-1 border-t md:border-t-0 md:border-l border-zinc-200 pt-3 md:pt-0 md:pl-4">
                      <span className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                        ESTADO DE CUENTA
                      </span>
                      {adeudoMXN > 0 ? (
                        <div className="text-xl xl:text-2xl font-black font-mono text-[#E10600]">
                          ${adeudoMXN.toFixed(2)}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 text-xl xl:text-2xl font-black font-mono text-[#10B981]">
                          <CheckCircle2 className="h-5 w-5 shrink-0" />
                          <span>$0.00</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {isDenied && display?.detalle && (
                    <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-bold text-[#E10600]">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>{display.detalle}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Fila inferior: Rutina de HOY en horizontal */}
              <div className="border-t border-zinc-200 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-base xl:text-lg font-black uppercase tracking-tight text-[#09090B] truncate">
                      HOY {todayRow?.dayLabel || 'ENTRENAMIENTO'} ·{' '}
                      {todayRow?.focusLabel || 'RUTINA DEL DÍA'}
                    </span>
                  </div>
                  <span className="rounded-full bg-[#E10600] px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-white shrink-0">
                    RUTINA ASIGNADA
                  </span>
                </div>

                {todayExercises.length > 0 ? (
                  <div className="grid grid-cols-4 gap-3">
                    {todayExercises.map((exName, idx) => (
                      <div
                        key={`today-ex-${idx}`}
                        className="rounded-xl border border-zinc-200 bg-[#F4F6F8] p-3.5 flex flex-col justify-between gap-1.5 min-w-0"
                      >
                        <span className="text-2xl font-black font-mono text-[#E10600] leading-none">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <p className="text-sm font-bold text-[#09090B] leading-snug line-clamp-2">
                          {exName}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-zinc-200 bg-[#F4F6F8] px-4 py-3 text-sm font-bold text-zinc-600">
                    Descanso activo / movilidad · Mantén tu racha constante.
                  </div>
                )}

                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  ✓ CONSULTA VIDEOS DE TÉCNICA Y PESOS EN TU APP MÓVIL
                </p>
              </div>
            </div>
          )}

          {/* Pie discreto de recepción */}
          <footer className="shrink-0 pt-4 mt-4 border-t border-zinc-100 flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleQuickDoorOpen}
                disabled={doorBusy}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-900 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <DoorOpen className="h-3.5 w-3.5" />
                <span>{doorBusy ? 'Abriendo...' : 'Abrir puerta'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('membresias')}
                className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
              >
                Membresías
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('informacion')}
                className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer"
              >
                Información
              </button>
              <button
                type="button"
                onClick={() => setRegistroActivo((prev) => !prev)}
                className={`inline-flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer ${
                  registroActivo
                    ? 'text-zinc-500 hover:text-zinc-900'
                    : 'text-[#F59E0B] hover:text-amber-700'
                }`}
              >
                {registroActivo ? (
                  <PauseCircle className="h-3.5 w-3.5" />
                ) : (
                  <PlayCircle className="h-3.5 w-3.5" />
                )}
                <span>{registroActivo ? 'Desactivar' : 'Activar'}</span>
              </button>
            </div>

            {doorFeedback && (
              <div className="rounded-lg bg-emerald-600 text-white px-3 py-1 text-xs font-bold shadow-sm">
                {doorFeedback}
              </div>
            )}
          </footer>
        </main>

        {/* Columna derecha: Monolito Negro del QR */}
        <aside className="col-span-4 xl:col-span-3 bg-[#0A0A0A] text-white flex flex-col items-center justify-center p-6 xl:p-8 border-l border-zinc-900 text-center gap-6">
          <div className="flex flex-col items-center gap-2.5">
            <h3 className="text-3xl font-black tracking-tight uppercase text-white leading-none">
              ESCANEA AQUÍ
            </h3>
            <span className="bg-[#E10600] text-white px-4 py-1 rounded-full text-sm font-bold">
              /mi-gym
            </span>
          </div>

          <MonitorCheckinQrBadge slug={state?.gymConfig?.slug} />

          <p className="text-xs tracking-widest text-zinc-400 uppercase font-semibold">
            TU RUTINA EN TU CELULAR · TU PROGRESO
          </p>
        </aside>
      </div>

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

    </div>
  );
}

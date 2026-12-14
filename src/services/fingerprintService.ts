import {
  getBridgeStatus,
  isNativeWebView2,
  releaseAndRestartHardware,
  requestNativeReadFingerprint,
  setBridgeListenerMode,
  subscribeBridgeEvents,
  syncBridgeTemplates,
  syncNativeMembersCache,
  waitForBridgeNextScan,
} from './hardwareBridge';
import { enrichMember, getMexicoDateString } from '../utils/memberEnrich';

export const SampleFormat = {
  Intermediate: 'Intermediate',
  PngImage: 'PngImage',
} as const;

export const BIOMETRIC_SAMPLE_FORMAT = SampleFormat.Intermediate;
export const ACCEPTED_CAPTURE_QUALITY = ['Good', 'Fair'] as const;
export const REJECTED_CAPTURE_QUALITY = ['NoFinger', 'TooLight', 'TooDark'] as const;
export const PROBABILITY_ONE = 0x7fffffff;
export const TARGET_FALSE_MATCH_RATE = Math.floor(PROBABILITY_ONE / 10000); // 214748 (~0.01% FAR)

export interface IndexedRamFingerprint {
  key: string;
  id: string;
  memberId: string;
  memberName: string;
  phone: string;
  huellaId: string;
  fingerprintId: string;
  fingerLabel: string;
  template: string;
  status: string;
  expiryDate: string;
  allowed: boolean;
  photoUrl?: string;
  streak?: number;
  bestStreak?: number;
}

export interface FingerprintReaderState {
  started: boolean;
  capturing: boolean;
  connected: boolean;
  reconnecting: boolean;
  restartPending: boolean;
  releasePending: boolean;
  readerOccupiedByOtherApp: boolean;
  occupiedDetail: string;
  turnstileOccupied: boolean;
  turnstileOccupiedDetail: string;
  readerLabel: string;
  sampleFormat: string;
  targetFalseMatchRate: number;
  ramTemplatesCount: number;
  syncingTemplates: boolean;
  lastError: string;
  lastStatus: Record<string, any> | null;
  updatedAt: number;
}

export interface FingerprintEventHandlers {
  onScan?: (evt: Record<string, any>) => void;
  onStatus?: (status: Record<string, any>) => void;
  onFingerprintMatch?: (evt: Record<string, any>) => void;
  onGateOpened?: (evt: Record<string, any>) => void;
  onError?: (err: any) => void;
}

const BACKOFF_RECONNECT_MS = 3000;
const CAPTURE_COOLDOWN_MS = 1500;

export function isHardwareWindowAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const pathname = String(window.location?.pathname || '').toLowerCase();
    const search = String(window.location?.search || '').toLowerCase();
    const params = new URLSearchParams(search);
    const viewParam = String(params.get('view') || '').toLowerCase();
    if (
      viewParam === 'monitor' ||
      /\/monitor(\/|$)/i.test(pathname) ||
      /\/mi-gym(\/|$)/i.test(pathname) ||
      /\/coach(\/|$)/i.test(pathname)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAcceptableCaptureQuality(evt: Record<string, any> | null | undefined): boolean {
  if (!evt || typeof evt !== 'object') return false;
  if (evt.mode === 'enroll') return true;
  const rawQuality = evt.quality ?? evt.sampleQuality ?? evt.captureFeedback ?? evt.Quality;
  if (rawQuality !== undefined && rawQuality !== null && String(rawQuality).trim() !== '') {
    const qNorm = String(rawQuality).trim().toLowerCase();
    if (
      qNorm === 'nofinger' ||
      qNorm === 'toolight' ||
      qNorm === 'toodark' ||
      qNorm === 'none' ||
      qNorm === 'corrupt' ||
      qNorm === 'empty'
    ) {
      return false;
    }
    if (qNorm === 'good' || qNorm === 'fair' || qNorm === '0' || qNorm === '1' || qNorm === '2') {
      return true;
    }
  }
  const hasPayload = Boolean(
    String(evt.sample || evt.templateBase64 || evt.template || '').trim() ||
      evt.nativeMatch ||
      evt.matched
  );
  return hasPayload;
}

class FingerprintSingletonService {
  private state: FingerprintReaderState = {
    started: false,
    capturing: false,
    connected: false,
    reconnecting: false,
    restartPending: false,
    releasePending: false,
    readerOccupiedByOtherApp: false,
    occupiedDetail: '',
    turnstileOccupied: false,
    turnstileOccupiedDetail: '',
    readerLabel: 'DigitalPersona U.are.U 4500',
    sampleFormat: BIOMETRIC_SAMPLE_FORMAT,
    targetFalseMatchRate: TARGET_FALSE_MATCH_RATE,
    ramTemplatesCount: 0,
    syncingTemplates: false,
    lastError: '',
    lastStatus: null,
    updatedAt: Date.now(),
  };

  private stateListeners = new Set<(st: FingerprintReaderState) => void>();
  private eventSubscribers = new Set<FingerprintEventHandlers>();
  private ramTemplates: IndexedRamFingerprint[] = [];
  private ramMembersById = new Map<string, Record<string, any>>();
  private unsubBridge: (() => void) | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollAbort: AbortController | null = null;
  private pollActive = false;
  private sseDeliveredOrConnected = false;
  private startPromise: Promise<FingerprintReaderState> | null = null;
  private autoBootReleaseAttempted = false;
  private lastVerifyCaptureAt = 0;
  private isEnrolling = false;
  private onReaderConnectedSyncHandler: (() => Promise<void> | void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('jso:enrollment-active', (evt: Event) => {
        const active = Boolean((evt as CustomEvent<{ active?: boolean }>)?.detail?.active);
        this.isEnrolling = active;
      });
    }
  }

  setEnrolling(active: boolean): void {
    this.isEnrolling = Boolean(active);
  }

  isEnrollmentInProgress(): boolean {
    return this.isEnrolling;
  }

  getState(): FingerprintReaderState {
    return { ...this.state };
  }

  subscribeState(listener: (st: FingerprintReaderState) => void): () => void {
    this.stateListeners.add(listener);
    try {
      listener(this.getState());
    } catch {
      // ignore subscriber render error
    }
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  subscribeEvents(handlers: FingerprintEventHandlers): () => void {
    this.eventSubscribers.add(handlers);
    if (this.state.lastStatus) {
      try {
        handlers.onStatus?.(this.state.lastStatus);
      } catch {
        // ignore
      }
    }
    return () => {
      this.eventSubscribers.delete(handlers);
    };
  }

  private emitState(patch: Partial<FingerprintReaderState>) {
    this.state = {
      ...this.state,
      ...patch,
      updatedAt: Date.now(),
    };
    const snapshot = this.getState();
    this.stateListeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {
        // ignore listener failure
      }
    });
  }

  setTemplateSyncHandler(handler: (() => Promise<void> | void) | null): void {
    this.onReaderConnectedSyncHandler = handler;
  }

  private isInVerifyCooldown(): boolean {
    const now = Date.now();
    if (now - this.lastVerifyCaptureAt < CAPTURE_COOLDOWN_MS) {
      return true;
    }
    this.lastVerifyCaptureAt = now;
    return false;
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleBackgroundReconnect(reason = '') {
    if (this.reconnectTimer || !this.state.started) return;
    this.emitState({
      reconnecting: true,
      capturing: false,
      connected: false,
      lastError: reason || this.state.lastError,
    });
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (!this.state.started) return;
      try {
        await this.stopAcquisition({ keepDesiredStarted: true });
        await this.startAcquisition({ forceRestart: false });
      } catch {
        this.scheduleBackgroundReconnect('Reintentando conexión con U.are.U 4500...');
      }
    }, BACKOFF_RECONNECT_MS);
  }

  private isOccupiedHardwareMessage(err: any): boolean {
    const rawMsg = String(err?.message || err?.error || err || '').toLowerCase();
    return (
      rawMsg.includes('failed to start acquisition') ||
      rawMsg.includes('otro programa') ||
      rawMsg.includes('in use') ||
      rawMsg.includes('en uso') ||
      rawMsg.includes('occupied') ||
      rawMsg.includes('ocupado') ||
      rawMsg.includes('access is denied') ||
      rawMsg.includes('acceso denegado') ||
      rawMsg.includes('puerto ocupado') ||
      (rawMsg.includes('busy') && !rawMsg.includes('network'))
    );
  }

  private isTransientAcquisitionError(err: any): boolean {
    const rawMsg = String(err?.message || err?.error || err || '').toLowerCase();
    return (
      rawMsg.includes('acquisition') ||
      rawMsg.includes('start') ||
      rawMsg.includes('capture') ||
      rawMsg.includes('reader') ||
      rawMsg.includes('usb') ||
      rawMsg.includes('failed') ||
      rawMsg.includes('timeout') ||
      rawMsg.includes('network')
    );
  }

  private applyBridgeStatusSnapshot(st: Record<string, any> | null) {
    if (!st || typeof st !== 'object') return;
    const isNative = Boolean(st.nativeApp || isNativeWebView2());
    const connected = Boolean(
      st?.fingerprintConnected ??
        (st?.hardware?.lector === true || st?.hardware?.lector?.connected) ??
        isNative
    );
    const capturing = Boolean(st?.capturing ?? connected);
    const label =
      st?.readerLabel ||
      st?.hardware?.lector?.label ||
      this.state.readerLabel ||
      'DigitalPersona U.are.U 4500';
    const rawReaderMsg = String(st?.readerConflictMessage || st?.lastStatusMessage || st?.error || '');
    const readerBusy = Boolean(
      st?.readerBusy || (!connected && this.isOccupiedHardwareMessage(rawReaderMsg))
    );
    const rawTurnMsg = String(
      st?.turnstileConflictMessage || st?.hardware?.torniquete?.error || ''
    );
    const turnstileBusy = Boolean(
      st?.turnstileBusy ||
        (!st?.turnstileConnected && this.isOccupiedHardwareMessage(rawTurnMsg))
    );

    const wasConnected = this.state.connected;
    if (connected) {
      this.clearReconnectTimer();
    }

    const bridgeTplCount = Number(st?.enrolledTemplatesCount) || 0;
    this.emitState({
      connected,
      capturing,
      reconnecting: connected ? false : this.state.reconnecting,
      readerOccupiedByOtherApp: connected ? false : readerBusy,
      occupiedDetail: connected ? '' : readerBusy ? rawReaderMsg : '',
      turnstileOccupied: st?.turnstileConnected ? false : turnstileBusy,
      turnstileOccupiedDetail: st?.turnstileConnected ? '' : turnstileBusy ? rawTurnMsg : '',
      readerLabel: label,
      lastStatus: st,
      ramTemplatesCount: this.ramTemplates.length > 0 ? this.ramTemplates.length : bridgeTplCount,
      ...(connected ? { lastError: '' } : {}),
    });

    if (connected && !wasConnected) {
      syncBridgeTemplates().catch(() => {});
      if (typeof this.onReaderConnectedSyncHandler === 'function') {
        Promise.resolve(this.onReaderConnectedSyncHandler()).catch(() => {});
      }
    }

    this.eventSubscribers.forEach((sub) => {
      try {
        sub.onStatus?.(st);
      } catch {
        // ignore
      }
    });
  }

  private startHttpLongPollFallback() {
    if (this.pollActive || isNativeWebView2() || !this.state.started) return;
    this.pollActive = true;
    const controller = new AbortController();
    this.pollAbort = controller;

    (async () => {
      while (
        this.state.started &&
        !controller.signal.aborted &&
        !this.sseDeliveredOrConnected
      ) {
        try {
          const nextScan = await waitForBridgeNextScan({
            mode: 'verify',
            timeoutMs: 25000,
            signal: controller.signal,
          });
          if (!this.state.started || controller.signal.aborted || nextScan?.aborted) break;

          if (nextScan?.ok && nextScan?.sample && isAcceptableCaptureQuality(nextScan)) {
            this.emitState({ connected: true, capturing: true, reconnecting: false, lastError: '' });
            this.eventSubscribers.forEach((sub) => {
              try {
                sub.onScan?.(nextScan);
              } catch {
                // ignore
              }
            });
          } else if (nextScan?.unreachable || this.isTransientAcquisitionError(nextScan?.error)) {
            this.emitState({ reconnecting: true, capturing: false });
            await new Promise((r) => setTimeout(r, BACKOFF_RECONNECT_MS));
          }
        } catch {
          if (controller.signal.aborted || !this.state.started) break;
          await new Promise((r) => setTimeout(r, BACKOFF_RECONNECT_MS));
        }
      }
      this.pollActive = false;
    })();
  }

  /**
   * Inicia la adquisición biométrica UNA sola vez de forma idempotente (Singleton)
   * exclusivamente en la ventana principal de Recepción/Admin.
   * El 2do Monitor (/monitor) y /mi-gym nunca inicializan el hardware USB.
   */
  async startAcquisition({
    forceRestart = false,
    isolatedMode = false,
  }: { forceRestart?: boolean; isolatedMode?: boolean } = {}): Promise<FingerprintReaderState> {
    if (isolatedMode || !isHardwareWindowAllowed()) {
      await this.stopAcquisition({ keepDesiredStarted: false });
      return this.getState();
    }

    if (!forceRestart && this.state.started && this.unsubBridge) {
      if (this.state.capturing || this.state.connected) {
        return this.getState();
      }
      if (this.startPromise) {
        return this.startPromise;
      }
    }

    if (this.startPromise && !forceRestart) {
      return this.startPromise;
    }

    const runner = (async (): Promise<FingerprintReaderState> => {
      this.clearReconnectTimer();
      this.emitState({
        started: true,
        reconnecting: forceRestart,
        sampleFormat: BIOMETRIC_SAMPLE_FORMAT,
        targetFalseMatchRate: TARGET_FALSE_MATCH_RATE,
      });

      if (!this.unsubBridge) {
        this.sseDeliveredOrConnected = false;
        this.unsubBridge = subscribeBridgeEvents({
          onStatus: (nativeSt) => {
            this.sseDeliveredOrConnected = true;
            this.applyBridgeStatusSnapshot(nativeSt);
          },
          onFingerprintMatch: (evt) => {
            if (this.isEnrolling || this.isInVerifyCooldown()) {
              return;
            }
            this.sseDeliveredOrConnected = true;
            this.emitState({ connected: true, capturing: true, reconnecting: false, lastError: '' });
            this.eventSubscribers.forEach((sub) => {
              try {
                sub.onFingerprintMatch?.(evt);
              } catch {
                // ignore
              }
            });
          },
          onScan: (evt) => {
            if (this.isEnrolling && evt?.mode !== 'enroll') {
              return;
            }
            if (evt?.mode !== 'enroll' && this.isInVerifyCooldown()) {
              return;
            }
            if (!isAcceptableCaptureQuality(evt)) {
              return;
            }
            this.sseDeliveredOrConnected = true;
            this.emitState({ connected: true, capturing: true, reconnecting: false, lastError: '' });
            this.eventSubscribers.forEach((sub) => {
              try {
                sub.onScan?.(evt);
              } catch {
                // ignore
              }
            });
          },
          onGateOpened: (evt) => {
            this.eventSubscribers.forEach((sub) => {
              try {
                sub.onGateOpened?.(evt);
              } catch {
                // ignore
              }
            });
          },
          onReconnectState: (online) => {
            if (!online && this.state.started) {
              this.emitState({ reconnecting: true });
            }
          },
          onError: (err) => {
            const msg = String(err?.message || err?.error || 'Error transitorio del lector U.are.U 4500');
            const isOccupied = Boolean(err?.busy) || this.isOccupiedHardwareMessage(msg);
            if (err?.source === 'turnstile') {
              if (isOccupied) {
                this.emitState({
                  turnstileOccupied: true,
                  turnstileOccupiedDetail: msg,
                });
              }
            } else {
              if (isOccupied) {
                this.emitState({
                  readerOccupiedByOtherApp: true,
                  occupiedDetail: msg,
                  lastError: msg,
                });
                if (!this.autoBootReleaseAttempted && !this.state.releasePending) {
                  this.autoBootReleaseAttempted = true;
                  this.releaseAndRestartReader().catch(() => {});
                }
              }
              if (this.isTransientAcquisitionError(msg) || isNativeWebView2()) {
                this.scheduleBackgroundReconnect(msg);
              } else if (!this.sseDeliveredOrConnected) {
                this.startHttpLongPollFallback();
              }
            }
            this.eventSubscribers.forEach((sub) => {
              try {
                sub.onError?.(err);
              } catch {
                // ignore
              }
            });
          },
        });
      }

      try {
        if (isNativeWebView2()) {
          const readRes = await requestNativeReadFingerprint();
          if (readRes?.ok || readRes?.connected || readRes?.capturing) {
            this.emitState({
              connected: true,
              capturing: Boolean(readRes.capturing ?? true),
              reconnecting: false,
              readerOccupiedByOtherApp: false,
              occupiedDetail: '',
              readerLabel: readRes.readerLabel || this.state.readerLabel,
              lastError: '',
            });
          } else if (
            readRes?.readerBusy ||
            this.isOccupiedHardwareMessage(readRes?.message)
          ) {
            this.emitState({
              connected: false,
              capturing: false,
              readerOccupiedByOtherApp: true,
              occupiedDetail: readRes?.message || 'Lector U.are.U 4500 retenido por otro programa.',
              lastError: readRes?.message || '',
            });
            if (!this.autoBootReleaseAttempted && !this.state.releasePending) {
              this.autoBootReleaseAttempted = true;
              this.releaseAndRestartReader().catch(() => {});
            }
          } else if (this.isTransientAcquisitionError(readRes?.message)) {
            this.scheduleBackgroundReconnect(readRes?.message || 'Error iniciando lector U.are.U 4500');
          }
        } else {
          const st = await getBridgeStatus();
          if (st?.online || st?.nativeApp) {
            this.applyBridgeStatusSnapshot(st);
          }
          if (!this.sseDeliveredOrConnected) {
            this.startHttpLongPollFallback();
          }
        }
      } catch (err) {
        this.scheduleBackgroundReconnect(
          err instanceof Error ? err.message : 'Reconectando lector biométrico...'
        );
      }

      return this.getState();
    })();

    this.startPromise = runner;
    try {
      return await runner;
    } finally {
      if (this.startPromise === runner) {
        this.startPromise = null;
      }
    }
  }

  async stopAcquisition({ keepDesiredStarted = false } = {}): Promise<void> {
    this.clearReconnectTimer();
    if (this.pollAbort) {
      try {
        this.pollAbort.abort();
      } catch {
        // ignore
      }
      this.pollAbort = null;
    }
    this.pollActive = false;

    if (this.unsubBridge) {
      try {
        this.unsubBridge();
      } catch {
        // ignore
      }
      this.unsubBridge = null;
    }

    if (!keepDesiredStarted) {
      this.emitState({
        started: false,
        capturing: false,
        reconnecting: false,
      });
    } else {
      this.emitState({
        capturing: false,
      });
    }
  }

  /**
   * Libera procesos conflictivos del sistema anterior, reinicia el servicio biométrico
   * de Windows (DpHostW / WbioSrvc) y ejecuta stopAcquisition() + startAcquisition() limpio.
   */
  async releaseAndRestartReader(): Promise<{ ok: boolean; message: string; state: FingerprintReaderState }> {
    if (!isHardwareWindowAllowed()) {
      await this.stopAcquisition({ keepDesiredStarted: false });
      return { ok: false, message: 'Ventana aislada sin control de hardware.', state: this.getState() };
    }
    this.emitState({ releasePending: true, restartPending: true, reconnecting: true });
    try {
      await this.stopAcquisition({ keepDesiredStarted: true });
      const relRes = await releaseAndRestartHardware({ target: 'all' });
      await new Promise((r) => setTimeout(r, 300));
      const nextState = await this.startAcquisition({ forceRestart: true });
      const resolvedOk = Boolean(relRes?.ok || nextState?.connected || nextState?.capturing);
      this.emitState({
        readerOccupiedByOtherApp: resolvedOk ? false : Boolean(relRes?.readerBusy ?? !nextState?.connected),
        occupiedDetail: resolvedOk ? '' : relRes?.message || this.state.occupiedDetail,
        turnstileOccupied: Boolean(relRes?.turnstileBusy),
        turnstileOccupiedDetail: relRes?.turnstileBusy ? relRes?.message || '' : '',
      });
      return {
        ok: resolvedOk,
        message: relRes?.message || (resolvedOk ? 'Lector liberado y reiniciado.' : 'No se pudo liberar el lector.'),
        state: this.getState(),
      };
    } finally {
      this.emitState({ releasePending: false, restartPending: false });
    }
  }

  /**
   * Reinicio manual limpio en 1 clic: stopAcquisition() + RESTART_READER + startAcquisition().
   */
  async restartReader(): Promise<FingerprintReaderState> {
    if (!isHardwareWindowAllowed()) {
      await this.stopAcquisition({ keepDesiredStarted: false });
      return this.getState();
    }
    this.emitState({ restartPending: true, reconnecting: true, lastError: '' });
    try {
      await this.stopAcquisition({ keepDesiredStarted: true });

      if (isNativeWebView2()) {
        try {
          (window as any).chrome.webview.postMessage({
            type: 'RESTART_READER',
            sampleFormat: BIOMETRIC_SAMPLE_FORMAT,
            targetFalseMatchRate: TARGET_FALSE_MATCH_RATE,
            requestId: `wv-restart-${Date.now()}`,
          });
        } catch {
          // ignore postMessage error
        }
        await new Promise((r) => setTimeout(r, 350));
      } else {
        await setBridgeListenerMode('verify').catch(() => {});
        await new Promise((r) => setTimeout(r, 250));
      }

      const nextState = await this.startAcquisition({ forceRestart: true });
      return nextState;
    } finally {
      this.emitState({ restartPending: false });
    }
  }

  /**
   * Construye el índice en memoria RAM con TODAS las huellas del padrón:
   * `fingerprint_template`, `fingerprint_template_alt` y registros de `public.member_fingerprints`.
   */
  syncRamTemplatesIndex({
    gymId = 'default',
    members = [],
    memberFingerprints = [],
    graceRuleEnabled = false,
    graceDaysLimit = 1,
  }: {
    gymId?: string;
    members?: Record<string, any>[];
    memberFingerprints?: Record<string, any>[];
    graceRuleEnabled?: boolean;
    graceDaysLimit?: number;
  } = {}): IndexedRamFingerprint[] {
    const membersArr = Array.isArray(members) ? members : [];
    const extraFpArr = Array.isArray(memberFingerprints) ? memberFingerprints : [];

    const extraByMemberId = new Map<string, Record<string, any>[]>();
    for (const row of extraFpArr) {
      if (!row || !row.member_id || !row.fingerprint_template) continue;
      const mid = String(row.member_id).trim();
      const bucket = extraByMemberId.get(mid) || [];
      bucket.push(row);
      extraByMemberId.set(mid, bucket);
    }

    const nextIndex: IndexedRamFingerprint[] = [];
    const seenTemplatePerMember = new Set<string>();
    const nextMembersMap = new Map<string, Record<string, any>>();
    const membersForNative: Record<string, any>[] = [];

    const todayMexicoISO = getMexicoDateString();

    for (const rawMember of membersArr) {
      if (!rawMember?.id) continue;
      const memberId = String(rawMember.id).trim();
      const enriched = enrichMember(rawMember);
      const expiryDate = String(
        rawMember.fechaVencimiento || rawMember.expiry_date || rawMember.expires_at || ''
      ).slice(0, 10);
      const hasValidMexicoExpiry = expiryDate ? expiryDate >= todayMexicoISO : true;
      const allowed =
        (enriched.estadoVencimiento !== 'vencido' && hasValidMexicoExpiry) ||
        (Boolean(graceRuleEnabled) && enriched.diasVencido <= (Number(graceDaysLimit) || 1));
      const memberName = String(rawMember.nombre || rawMember.name || 'Socio').trim();
      const phone = String(rawMember.telefono || rawMember.phone || '').trim();
      const status = String(rawMember.status || rawMember.estado || 'active');
      const fpId = String(rawMember.fingerprint_id || rawMember.huellaId || memberId).trim();
      const photoUrl = String(rawMember.photo_url || rawMember.foto || '').trim();
      const streak = Number(rawMember.streak) || 0;
      const bestStreak = Number(rawMember.best_streak) || 0;

      const memberExtras = [
        ...(Array.isArray(rawMember.memberFingerprints) ? rawMember.memberFingerprints : []),
        ...(extraByMemberId.get(memberId) || []),
      ];

      nextMembersMap.set(memberId, rawMember);
      membersForNative.push({
        ...rawMember,
        memberFingerprints: memberExtras,
      });

      const pushEntry = (tpl: string, fingerLabel: string, customId = '') => {
        const cleanTpl = String(tpl || '').trim();
        if (!cleanTpl || cleanTpl.length <= 20) return;
        const dedupKey = `${memberId}::${cleanTpl}`;
        if (seenTemplatePerMember.has(dedupKey)) return;
        seenTemplatePerMember.add(dedupKey);
        nextIndex.push({
          key: `${memberId}::${fingerLabel}::${nextIndex.length}`,
          id: memberId,
          memberId,
          memberName,
          phone,
          huellaId: customId || fpId || memberId,
          fingerprintId: customId || fpId || memberId,
          fingerLabel,
          template: cleanTpl,
          status,
          expiryDate,
          allowed,
          photoUrl,
          streak,
          bestStreak,
        });
      };

      pushEntry(rawMember.huellaTemplate || rawMember.fingerprint_template || '', 'Principal', fpId);
      pushEntry(
        rawMember.huellaTemplateAlt || rawMember.fingerprint_template_alt || '',
        'Alternativa',
        fpId
      );
      for (const extra of memberExtras) {
        pushEntry(
          extra?.fingerprint_template || extra?.template || '',
          extra?.finger_label || 'Adicional',
          extra?.fingerprint_id || fpId
        );
      }
    }

    this.ramTemplates = nextIndex;
    this.ramMembersById = nextMembersMap;

    if (isNativeWebView2() && isHardwareWindowAllowed()) {
      syncNativeMembersCache(gymId, membersForNative);
    }

    this.emitState({
      ramTemplatesCount: nextIndex.length,
      updatedAt: Date.now(),
    });

    return nextIndex;
  }

  getRamTemplates(): IndexedRamFingerprint[] {
    return this.ramTemplates;
  }

  getRamMemberById(memberId: string): Record<string, any> | null {
    if (!memberId) return null;
    return this.ramMembersById.get(String(memberId).trim()) || null;
  }

  findDirectMatchInRam(scan: Record<string, any> | null | undefined): IndexedRamFingerprint | null {
    if (!scan || this.ramTemplates.length === 0) return null;
    const scanIdToken = String(scan.fingerprint_id || scan.huellaId || '').trim().toLowerCase();
    const scanTplToken = String(scan.template || scan.templateBase64 || '').trim();
    if (!scanIdToken && !scanTplToken) return null;

    for (const entry of this.ramTemplates) {
      const eId = String(entry.fingerprintId || entry.huellaId || '').trim().toLowerCase();
      if (scanIdToken && eId && eId !== 'activa' && eId === scanIdToken) {
        return entry;
      }
      if (scanTplToken && entry.template === scanTplToken) {
        return entry;
      }
    }
    return null;
  }

  emitUnknownFingerprintGlobal(detail: Record<string, any>): void {
    if (typeof window === 'undefined' || !isHardwareWindowAllowed()) return;
    try {
      window.dispatchEvent(new CustomEvent('jso:unknown-fingerprint', { detail }));
    } catch {
      // ignore event error
    }
  }

  /**
   * Recarga de inmediato las plantillas biométricas en memoria y en el caché del lector
   * para que el siguiente toque reconozca al socio recién vinculado sin reiniciar la app.
   */
  async reloadTemplates({
    gymId = 'default',
    members = [],
    memberFingerprints = [],
    graceRuleEnabled = false,
    graceDaysLimit = 1,
  }: {
    gymId?: string;
    members?: Record<string, any>[];
    memberFingerprints?: Record<string, any>[];
    graceRuleEnabled?: boolean;
    graceDaysLimit?: number;
  } = {}): Promise<IndexedRamFingerprint[]> {
    this.emitState({ syncingTemplates: true });
    try {
      const indexed = this.syncRamTemplatesIndex({
        gymId,
        members,
        memberFingerprints,
        graceRuleEnabled,
        graceDaysLimit,
      });
      if (isHardwareWindowAllowed()) {
        if (!isNativeWebView2()) {
          await setBridgeListenerMode('verify').catch(() => {});
        }
        await syncBridgeTemplates().catch(() => {});
      }
      return indexed;
    } finally {
      this.emitState({ syncingTemplates: false });
    }
  }
}

export const fingerprintService = new FingerprintSingletonService();
export default fingerprintService;

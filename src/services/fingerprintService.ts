import {
  getBridgeStatus,
  isNativeWebView2,
  requestNativeReadFingerprint,
  setBridgeListenerMode,
  subscribeBridgeEvents,
  syncNativeMembersCache,
  waitForBridgeNextScan,
} from './hardwareBridge';

export interface FingerprintReaderState {
  started: boolean;
  capturing: boolean;
  connected: boolean;
  reconnecting: boolean;
  restartPending: boolean;
  readerLabel: string;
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

class FingerprintSingletonService {
  private state: FingerprintReaderState = {
    started: false,
    capturing: false,
    connected: false,
    reconnecting: false,
    restartPending: false,
    readerLabel: 'DigitalPersona U.are.U 4500',
    lastError: '',
    lastStatus: null,
    updatedAt: Date.now(),
  };

  private stateListeners = new Set<(st: FingerprintReaderState) => void>();
  private eventSubscribers = new Set<FingerprintEventHandlers>();
  private unsubBridge: (() => void) | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollAbort: AbortController | null = null;
  private pollActive = false;
  private sseDeliveredOrConnected = false;
  private startPromise: Promise<FingerprintReaderState> | null = null;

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

    if (connected) {
      this.clearReconnectTimer();
    }

    this.emitState({
      connected,
      capturing,
      reconnecting: connected ? false : this.state.reconnecting,
      readerLabel: label,
      lastStatus: st,
      ...(connected ? { lastError: '' } : {}),
    });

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

          if (nextScan?.ok && nextScan?.sample) {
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
   * Inicia la adquisición biométrica UNA sola vez de forma idempotente (Singleton).
   * Cambiar entre pestañas o re-renderizar reutiliza la sesión activa sin reiniciar el SDK.
   */
  async startAcquisition({ forceRestart = false } = {}): Promise<FingerprintReaderState> {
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
      });

      if (!this.unsubBridge) {
        this.sseDeliveredOrConnected = false;
        this.unsubBridge = subscribeBridgeEvents({
          onStatus: (nativeSt) => {
            this.sseDeliveredOrConnected = true;
            this.applyBridgeStatusSnapshot(nativeSt);
          },
          onFingerprintMatch: (evt) => {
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
            if (this.isTransientAcquisitionError(msg) || isNativeWebView2()) {
              this.scheduleBackgroundReconnect(msg);
            } else if (!this.sseDeliveredOrConnected) {
              this.startHttpLongPollFallback();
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
              readerLabel: readRes.readerLabel || this.state.readerLabel,
              lastError: '',
            });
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
   * Reinicio manual limpio en 1 clic: stopAcquisition() + RESTART_READER + startAcquisition().
   */
  async restartReader(): Promise<FingerprintReaderState> {
    this.emitState({ restartPending: true, reconnecting: true, lastError: '' });
    try {
      await this.stopAcquisition({ keepDesiredStarted: true });

      if (isNativeWebView2()) {
        try {
          (window as any).chrome.webview.postMessage({
            type: 'RESTART_READER',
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
   * Recarga de inmediato las plantillas biométricas en memoria y en el caché del lector
   * para que el siguiente toque reconozca al socio recién vinculado sin reiniciar la app.
   */
  async reloadTemplates({
    gymId = 'default',
    members = [],
  }: {
    gymId?: string;
    members?: Record<string, any>[];
  } = {}): Promise<void> {
    if (isNativeWebView2()) {
      syncNativeMembersCache(gymId, members);
    } else {
      await setBridgeListenerMode('verify').catch(() => {});
    }
    this.emitState({
      updatedAt: Date.now(),
    });
  }
}

export const fingerprintService = new FingerprintSingletonService();
export default fingerprintService;

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { resetGymState } from '../utils/storage';

import { clearSyncQueue } from '../utils/syncQueue';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error, info) {
    console.error('J$O ErrorBoundary:', error, info);
  }

  handleRecover = () => {
    try {
      clearSyncQueue();
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('jso_sync_queue');
        window.localStorage.removeItem('jso_offline_queue');
        window.localStorage.removeItem('gymflow_sync_queue_v1');
      }
      resetGymState();
    } catch {
      // ignore storage cleanup failure
    }
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F9FA] text-[#0A0A0A] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3 text-neutral-900 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-base font-bold tracking-tight">
                Recuperación Segura — J$O
              </h1>
            </div>
            <p className="text-sm text-neutral-600 mb-4 leading-relaxed">
              Ocurrió un problema inesperado en esta pantalla. Puedes limpiar la caché local para
              continuar operando con normalidad.
            </p>
            <div className="rounded-lg bg-neutral-100 border border-neutral-200 p-3 mb-5 font-mono text-xs text-neutral-700 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={this.handleRecover}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reiniciar y limpiar caché local
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

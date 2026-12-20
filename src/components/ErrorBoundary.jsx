import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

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
    console.error('BLACK HORSE ErrorBoundary:', error, info);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleRetryView = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleSoftReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const { sectionName, compact = false } = this.props;
      const title = sectionName
        ? `Error en ${sectionName}`
        : 'Recuperación Segura de Sesión';
      const subtitle = sectionName
        ? `Ocurrió un error al mostrar ${sectionName}, pero tus datos locales y de sesión permanecen protegidos.`
        : 'Se detectó una interrupción inesperada en esta pantalla, pero tus datos guardados y sesión están protegidos.';

      if (compact) {
        return (
          <div className="w-full py-10 px-4 flex items-center justify-center">
            <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#121215] p-6 text-center space-y-4 shadow-xl text-white">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 border border-red-500/35 text-red-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-red-400">
                  Panel del Gimnasio · AISLAMIENTO DE VISTA
                </p>
                <h2 className="text-lg font-black text-white">{title}</h2>
                <p className="text-xs text-zinc-400 leading-relaxed">{subtitle}</p>
              </div>
              {this.state.errorMessage && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-[11px] font-mono text-zinc-400 break-words">
                  {this.state.errorMessage}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={this.handleRetryView}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] hover:bg-red-700 px-4 py-2.5 text-xs font-black text-white transition cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reintentar vista
                </button>
                <button
                  type="button"
                  onClick={this.handleSoftReload}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-2.5 text-xs font-bold text-zinc-200 transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Recargar panel
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-[#121215] p-6 sm:p-8 text-center space-y-4 shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 border border-red-500/40 text-red-400">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-red-400">
                Panel del Gimnasio
              </p>
              <h1 className="text-xl font-black text-white">{title}</h1>
              <p className="text-xs text-zinc-400 leading-relaxed">{subtitle}</p>
            </div>
            {this.state.errorMessage && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-[11px] font-mono text-zinc-400 break-words">
                {this.state.errorMessage}
              </div>
            )}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={this.handleRetryView}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#E10600] hover:bg-red-700 px-5 py-3 text-sm font-black text-white shadow-lg transition cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Reintentar vista
              </button>
              <button
                type="button"
                onClick={this.handleSoftReload}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-5 py-2.5 text-xs font-bold text-zinc-200 transition cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Recargar panel
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

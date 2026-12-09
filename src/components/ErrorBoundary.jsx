import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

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

  handleSoftReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#27272A] bg-[#121215] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-white">
              <span className="h-10 w-10 rounded-xl bg-[#E10600]/20 border border-[#E10600]/40 text-[#E10600] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-[#E10600]">
                  BLACK HORSE
                </div>
                <h1 className="text-base font-extrabold tracking-tight text-white">
                  Recuperación Segura — BLACK HORSE
                </h1>
              </div>
            </div>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Ocurrió un problema inesperado en esta vista. Tu sesión y tu turno siguen activos;
              recarga el panel para continuar operando al instante.
            </p>
            <div className="rounded-xl bg-[#18181B] border border-[#27272A] p-3 font-mono text-xs text-zinc-300 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={this.handleSoftReload}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-3 text-sm font-black text-white hover:brightness-110 transition cursor-pointer shadow-sm"
            >
              <RefreshCw className="w-4 h-4" />
              Recargar panel
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export default function MobileOfflineBanner() {
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 0.5rem)' }}
      className="fixed left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-md pointer-events-none"
    >
      <div className="pointer-events-auto flex items-center justify-center gap-2 rounded-full border border-red-500/40 bg-[#141417]/95 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-red-100 shadow-xl shadow-black/50">
        <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#E10600]" />
        <span className="truncate">
          Sin conexión · Modo offline activo
        </span>
      </div>
    </div>
  );
}

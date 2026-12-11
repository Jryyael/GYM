import React from 'react';
import { Flame } from 'lucide-react';
import { COACH_OSVALDO_WARMUP_NOTICE } from '../utils/exerciseCatalog';

export default function CoachWarmupBanner({ dark = false }) {
  if (dark) {
    return (
      <div
        role="note"
        className="rounded-2xl border border-amber-500/45 bg-gradient-to-r from-[#1D1206] via-[#151215] to-[#121215] px-4 py-3 text-xs text-amber-100 flex items-start gap-2.5 shadow-sm"
      >
        <span className="h-7 w-7 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0 mt-0.5">
          <Flame className="h-4 w-4 text-amber-400" />
        </span>
        <div className="min-w-0 leading-relaxed">
          <div className="text-[10px] font-black uppercase tracking-widest text-amber-400 mb-0.5">
            Aviso del Coach Osvaldo Sánchez · Calentamiento y Seguridad
          </div>
          <p className="text-zinc-200 font-medium">{COACH_OSVALDO_WARMUP_NOTICE}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="note"
      className="rounded-2xl border border-amber-300 bg-amber-50/85 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5 shadow-2xs"
    >
      <span className="h-7 w-7 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0 mt-0.5">
        <Flame className="h-4 w-4 text-[#E10600]" />
      </span>
      <div className="min-w-0 leading-relaxed">
        <div className="text-[10px] font-black uppercase tracking-widest text-amber-800 mb-0.5">
          Aviso del Coach Osvaldo Sánchez · Calentamiento y Seguridad
        </div>
        <p className="text-amber-950 font-medium">{COACH_OSVALDO_WARMUP_NOTICE}</p>
      </div>
    </div>
  );
}

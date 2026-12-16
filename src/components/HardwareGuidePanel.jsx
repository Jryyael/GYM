import React from 'react';
import { Cpu, Flame, Server, WifiOff } from 'lucide-react';

export default function HardwareGuidePanel() {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-sm p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-200 pb-4">
        <div>
          <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#E10600]" />
            Conexión Física de Lector Biométrico + Torniquete
          </h3>
          <p className="text-xs text-zinc-600 mt-0.5">
            Compatible con controladoras estándar Wiegand 26/34, RS485 y TCP/IP (ZKTeco, Hikvision).
          </p>
        </div>
        <span className="font-mono text-[11px] rounded-lg border border-zinc-200 bg-slate-50 px-2.5 py-1 text-zinc-700 self-start">
          Relay 12V · Pulso 3000 ms
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4">
          <div className="font-semibold text-zinc-900 flex items-center gap-1.5 mb-1.5">
            <Server className="h-3.5 w-3.5 text-[#E10600]" /> Lector → Gateway → Relay
          </div>
          <p className="text-zinc-600 leading-relaxed">
            El lector envía la huella digital por Wiegand/RS485 al Edge Gateway local, que consulta
            estado de membresía y dispara el contacto seco <span className="font-mono text-zinc-900 font-semibold">NO/COM</span>{' '}
            durante 5 segundos.
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4">
          <div className="font-semibold text-zinc-900 flex items-center gap-1.5 mb-1.5">
            <WifiOff className="h-3.5 w-3.5 text-[#E10600]" /> Modo Offline en Cortes
          </div>
          <p className="text-zinc-600 leading-relaxed">
            Sincroniza una lista local en disco cada 60 segundos. Si falla internet, el torniquete
            sigue abriendo a socios al día en menos de 25 ms.
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-slate-50 p-4">
          <div className="font-semibold text-zinc-900 flex items-center gap-1.5 mb-1.5">
            <Flame className="h-3.5 w-3.5 text-[#E10600]" /> Emergencia Fail-Safe
          </div>
          <p className="text-zinc-600 leading-relaxed">
            Ante corte eléctrico o señal <span className="font-mono text-zinc-900 font-semibold">FIRE_IN</span>, el solenoide
            desacopla el brazo para evacuación libre inmediata.
          </p>
        </div>
      </div>

      <pre className="overflow-x-auto rounded-xl border border-zinc-200 bg-slate-900 p-4 text-[11px] font-mono text-zinc-100 leading-relaxed">
{`POST /api/v1/access/verify
{ "deviceId": "TURN-01", "method": "FINGERPRINT_WIEGAND", "token": "fp_101" }
→ { "allow": true, "relayMs": 3000, "status": "Al día", "liveOccupancy": 49 }`}
      </pre>
    </div>
  );
}

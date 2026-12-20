import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatMXN } from '../utils/storage';
import { toISODate } from '../utils/memberEnrich';
import { resolveTenantBrandName } from '../utils/brandUtils';

export const THERMAL_PRINT_EVENT = 'jso:print-thermal-ticket';

export function dispatchInDomThermalPrint(ticket, paperWidth = '58mm') {
  if (typeof window === 'undefined') return false;
  window.dispatchEvent(
    new CustomEvent(THERMAL_PRINT_EVENT, {
      detail: { ticket, paperWidth: paperWidth === '80mm' ? '80mm' : '58mm' },
    })
  );
  return true;
}

export function ThermalReceiptSheet({ ticket, paperWidth = '58mm' }) {
  if (!ticket) return null;
  const is80 = paperWidth === '80mm';
  const sheetClass = is80 ? 'jso-thermal-sheet-80' : 'jso-thermal-sheet-58';
  const title =
    ticket.type === 'corte'
      ? 'CORTE DE CAJA'
      : ticket.type === 'prueba'
      ? 'TICKET DE PRUEBA'
      : ticket.type === 'membresia'
      ? 'COMPROBANTE DE MEMBRESÍA'
      : 'TICKET DE VENTA';

  const corte = ticket.corteSummary;
  const items = Array.isArray(ticket.items) ? ticket.items : [];

  return (
    <div
      className={`jso-thermal-print-sheet ${sheetClass} mx-auto bg-white text-black font-mono leading-snug`}
      style={{
        width: is80 ? '80mm' : '58mm',
        padding: '3mm 2.5mm 6mm',
        fontSize: is80 ? '12px' : '11px',
      }}
    >
      <div className="text-center font-black uppercase text-sm tracking-tight">
        {resolveTenantBrandName(ticket?.gymName)}
      </div>
      {ticket.subtitle && (
        <div className="text-center text-[10px]">{ticket.subtitle}</div>
      )}
      <div className="text-center font-bold mt-0.5">{title}</div>
      <div className="text-center text-[10px]">
        {ticket.fecha || toISODate()} {ticket.hora || ''}
      </div>
      {ticket.folio && (
        <div className="text-center text-[10px]">Folio: {ticket.folio}</div>
      )}

      <hr className="border-t border-dashed border-black my-1.5" />

      {(ticket.turno || ticket.operador || ticket.socioNombre) && (
        <>
          <table className="w-full border-collapse text-[10px]">
            <tbody>
              {ticket.socioNombre && (
                <tr>
                  <td>Socio</td>
                  <td className="text-right font-bold">{ticket.socioNombre}</td>
                </tr>
              )}
              {ticket.turno && (
                <tr>
                  <td>Turno</td>
                  <td className="text-right">{ticket.turno}</td>
                </tr>
              )}
              {ticket.operador && (
                <tr>
                  <td>Operador</td>
                  <td className="text-right">{ticket.operador}</td>
                </tr>
              )}
            </tbody>
          </table>
          <hr className="border-t border-dashed border-black my-1.5" />
        </>
      )}

      {ticket.type === 'corte' && corte ? (
        <table className="w-full border-collapse">
          <tbody>
            <tr>
              <td>Fondo inicial</td>
              <td className="text-right">{formatMXN(corte.fondoInicialMXN || 0)}</td>
            </tr>
            <tr>
              <td>+ Ingresos efectivo</td>
              <td className="text-right">{formatMXN(corte.efectivoMXN || 0)}</td>
            </tr>
            <tr>
              <td>- Egresos efectivo</td>
              <td className="text-right">
                -{formatMXN(corte.efectivoEgresosMXN ?? corte.gastosMXN ?? 0)}
              </td>
            </tr>
            <tr>
              <td colSpan={2}>
                <hr className="border-t border-dashed border-black my-1" />
              </td>
            </tr>
            <tr className="font-black text-xs">
              <td>EFECTIVO ESPERADO</td>
              <td className="text-right">{formatMXN(corte.efectivoEsperadoMXN || 0)}</td>
            </tr>
            {corte.efectivoContadoMXN !== null && corte.efectivoContadoMXN !== undefined && (
              <tr>
                <td>Efectivo contado</td>
                <td className="text-right">{formatMXN(corte.efectivoContadoMXN)}</td>
              </tr>
            )}
            {corte.diferenciaMXN !== null && corte.diferenciaMXN !== undefined && (
              <tr>
                <td>Diferencia caja</td>
                <td className="text-right">{formatMXN(corte.diferenciaMXN)}</td>
              </tr>
            )}
          </tbody>
        </table>
      ) : (
        <table className="w-full border-collapse">
          <tbody>
            {items.map((it, idx) => {
              const qty = Number(it.qty) || 1;
              const sub = it.subtotal ?? (Number(it.precioMXN) || 0) * qty;
              return (
                <tr key={`${it.nombre || 'item'}-${idx}`}>
                  <td className="pr-1 align-top">
                    {qty}x {it.nombre}
                  </td>
                  <td className="text-right whitespace-nowrap align-top">
                    {formatMXN(sub)}
                  </td>
                </tr>
              );
            })}
            <tr>
              <td colSpan={2}>
                <hr className="border-t border-dashed border-black my-1.5" />
              </td>
            </tr>
            <tr className="font-black text-xs">
              <td>TOTAL PAGADO</td>
              <td className="text-right">{formatMXN(ticket.totalMXN || 0)}</td>
            </tr>
            {ticket.metodo && (
              <tr>
                <td>Método</td>
                <td className="text-right">{ticket.metodo}</td>
              </tr>
            )}
            {typeof ticket.efectivoRecibidoMXN === 'number' && ticket.efectivoRecibidoMXN > 0 && (
              <tr>
                <td>Recibido</td>
                <td className="text-right">{formatMXN(ticket.efectivoRecibidoMXN)}</td>
              </tr>
            )}
            {typeof ticket.cambioMXN === 'number' && ticket.cambioMXN >= 0 && (
              <tr>
                <td>Cambio</td>
                <td className="text-right">{formatMXN(ticket.cambioMXN)}</td>
              </tr>
            )}
            {ticket.fechaVencimiento && (
              <tr>
                <td className="pt-1 font-bold">Vence el</td>
                <td className="pt-1 text-right font-bold">{ticket.fechaVencimiento}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      <hr className="border-t border-dashed border-black my-1.5" />
      <div className="text-center text-[10px]">
        {ticket.footerNote || '¡Gracias por entrenar con nosotros!'}
      </div>
    </div>
  );
}

/**
 * Host global montado en document.body para impresión térmica instantánea (@media print 58mm / 80mm).
 */
export default function ThermalReceiptPrintHost() {
  const [printJob, setPrintJob] = useState(null);

  useEffect(() => {
    const handlePrintEvent = (evt) => {
      const detail = evt?.detail;
      if (!detail?.ticket) return;
      setPrintJob({
        ticket: detail.ticket,
        paperWidth: detail.paperWidth === '80mm' ? '80mm' : '58mm',
      });
      requestAnimationFrame(() => {
        setTimeout(() => {
          try {
            window.print();
          } catch {
            // ignore print errors in headless environments
          }
        }, 40);
      });
    };

    const handleAfterPrint = () => {
      setPrintJob(null);
    };

    window.addEventListener(THERMAL_PRINT_EVENT, handlePrintEvent);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener(THERMAL_PRINT_EVENT, handlePrintEvent);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <div id="jso-thermal-print-root" className="hidden print:block" aria-hidden="true">
      {printJob ? (
        <ThermalReceiptSheet ticket={printJob.ticket} paperWidth={printJob.paperWidth} />
      ) : null}
    </div>,
    document.body
  );
}

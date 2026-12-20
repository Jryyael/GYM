import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Check,
  Lock,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { formatMXN } from '../utils/storage';
import { resolveTenantBrandName } from '../utils/brandUtils';
import { loadHardwareConfig, playHardwareTone, saveHardwareConfig } from '../services/hardwareConfigStore';
import { notifyNativeScannerActivity } from '../services/hardwareBridge';
import { printThermalTicket } from '../services/thermalPrinterService';
import SafeImage from './SafeImage';

export interface BarcodeProduct {
  id: string;
  barcode?: string;
  sku?: string;
  nombre: string;
  categoria?: string;
  precioMXN: number;
  stock: number;
  unidad?: string;
  imagenUrl?: string;
}

export interface HidMemberRecord {
  id: string;
  nombre?: string;
  name?: string;
  telefono?: string;
  phone?: string;
  huellaId?: string;
}

interface GlobalBarcodePOSListenerProps {
  products: BarcodeProduct[];
  members?: HidMemberRecord[];
  gymConfig?: {
    nombreGym?: string;
    hardwareConfig?: ReturnType<typeof loadHardwareConfig>;
  };
  theme?: { buttonStyle?: React.CSSProperties };
  activeUser?: { nombre?: string; rol?: string } | null;
  currentShift?: string;
  isCashOpen?: boolean;
  isAdmin?: boolean;
  disabled?: boolean;
  onCompleteSale?: (payload: {
    items: Array<{ productId: string; nombre: string; qty: number }>;
    method: string;
  }) => boolean | void;
  onBarcodeMatchedProduct?: (product: BarcodeProduct) => void;
  onMemberQrOrBarcodeCheckin?: (member: HidMemberRecord, rawCode: string) => void;
  onOpenCashShift?: (payload: { turno?: string; fondoInicialMXN?: number }) => void;
  onRegisterProductWithBarcode?: (barcode: string) => void;
  onNotify?: (msg: string) => void;
}

/** Determina si el foco actual pertenece a un campo editable que debe ignorar ráfagas HID. */
export function isEditableElementForBarcode(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.dataset?.barcodeListener === 'allow') return false;
  const tag = el.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

/** Busca un socio a partir de un token leído por pistola HID láser o escáner QR USB (sin enfocar input). */
export function findMemberByBarcodeOrQr(
  members: HidMemberRecord[],
  rawCode: string
): HidMemberRecord | null {
  const code = String(rawCode || '').trim();
  if (!code || !Array.isArray(members) || members.length === 0) return null;

  let extractedId = '';
  // Formato credencial /mi-gym: JSO|<gymId>|<memberId>|<phoneOrHuella>
  if (/^JSO\|/i.test(code)) {
    const parts = code.split('|');
    if (parts[2]) extractedId = String(parts[2]).trim();
  } else if (code.startsWith('{') && code.endsWith('}')) {
    try {
      const parsed = JSON.parse(code);
      if (parsed?.memberId || parsed?.id) {
        extractedId = String(parsed.memberId || parsed.id).trim();
      }
    } catch {
      // ignore invalid JSON
    }
  } else if (/memberId=([^&\s]+)/i.test(code)) {
    const m = code.match(/memberId=([^&\s]+)/i);
    if (m?.[1]) extractedId = decodeURIComponent(m[1]).trim();
  }

  const candidateLower = (extractedId || code).toLowerCase();
  const digits = code.replace(/\D/g, '');
  const cleanPhone = digits.length >= 10 ? digits.slice(-10) : '';

  return (
    members.find((m) => {
      const mid = String(m.id || '').trim().toLowerCase();
      const mHuella = String(m.huellaId || '').trim().toLowerCase();
      const mPhoneDigits = String(m.telefono || m.phone || '').replace(/\D/g, '').slice(-10);
      if (mid && mid === candidateLower) return true;
      if (mHuella && mHuella === candidateLower) return true;
      if (cleanPhone && mPhoneDigits && cleanPhone === mPhoneDigits) return true;
      return false;
    }) || null
  );
}

/** Busca un producto por código de barras (coincidencia exacta normalizada). */
export function findProductByBarcode(
  products: BarcodeProduct[],
  rawCode: string
): BarcodeProduct | null {
  const normalized = String(rawCode || '').trim().toLowerCase();
  if (!normalized) return null;
  return (
    (products || []).find((p) => {
      const bc = String(p.barcode || '').trim().toLowerCase();
      const sku = String(p.sku || '').trim().toLowerCase();
      return (bc && bc === normalized) || (sku && sku === normalized);
    }) || null
  );
}

/**
 * Listener global HID para pistola lectora de códigos de barras + Ventana Emergente de Cobro Rápido (POS Express).
 */
export default function GlobalBarcodePOSListener({
  products = [],
  members = [],
  gymConfig,
  theme,
  activeUser,
  currentShift = 'Matutino',
  isCashOpen = true,
  isAdmin = true,
  disabled = false,
  onCompleteSale,
  onBarcodeMatchedProduct,
  onMemberQrOrBarcodeCheckin,
  onOpenCashShift,
  onRegisterProductWithBarcode,
  onNotify,
}: GlobalBarcodePOSListenerProps) {
  const [expressOpen, setExpressOpen] = useState(false);
  const [cart, setCart] = useState<Array<{ productId: string; qty: number }>>([]);
  const [paymentMethod, setPaymentMethod] = useState<'Efectivo' | 'Transferencia'>('Efectivo');
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [lastScannedLabel, setLastScannedLabel] = useState('');
  const [modalError, setModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const bufferRef = useRef('');
  const lastKeyAtRef = useRef(0);

  const hardwareCfg = useMemo(
    () => loadHardwareConfig(gymConfig?.hardwareConfig),
    [gymConfig?.hardwareConfig]
  );

  const processBarcodeScan = useCallback(
    (rawCode: string) => {
      const code = String(rawCode || '').trim();
      if (!code || disabled) return;

      const minLength = Math.max(2, Number(hardwareCfg.barcode.minLength) || 4);
      if (code.length < minLength) return;

      notifyNativeScannerActivity();

      // 1. Prioridad Check-in instantáneo si el escáner HID leyó una credencial / QR / clave de socio
      if (hardwareCfg.barcode.checkinOnMemberScan !== false && onMemberQrOrBarcodeCheckin) {
        const matchedMember = findMemberByBarcodeOrQr(members, code);
        if (matchedMember) {
          if (hardwareCfg.barcode.playBeepOnScan) {
            playHardwareTone('access_ok');
          }
          setUnknownBarcode(null);
          setModalError('');
          setExpressOpen(false);
          onMemberQrOrBarcodeCheckin(matchedMember, code);
          return;
        }
      }

      const found = findProductByBarcode(products, code);
      if (!found) {
        if (hardwareCfg.barcode.playBeepOnScan) {
          playHardwareTone('scan_unknown');
        }
        setModalError('');
        setUnknownBarcode(code);
        return;
      }

      if (onBarcodeMatchedProduct) {
        if (hardwareCfg.barcode.playBeepOnScan) {
          playHardwareTone((Number(found.stock) || 0) > 0 ? 'scan_ok' : 'scan_unknown');
        }
        setUnknownBarcode(null);
        setModalError('');
        setExpressOpen(false);
        onBarcodeMatchedProduct(found);
        return;
      }

      if ((Number(found.stock) || 0) <= 0) {
        if (hardwareCfg.barcode.playBeepOnScan) {
          playHardwareTone('scan_unknown');
        }
        setUnknownBarcode(null);
        setModalError(`${found.nombre} (${code}) está agotado (stock 0).`);
        setExpressOpen(true);
        return;
      }

      if (hardwareCfg.barcode.playBeepOnScan) {
        playHardwareTone('scan_ok');
      }

      setUnknownBarcode(null);
      setModalError('');
      setLastScannedLabel(`${found.nombre} · ${code}`);
      setCart((prev) => {
        const existing = prev.find((it) => it.productId === found.id);
        if (existing) {
          if (existing.qty >= Number(found.stock || 0)) {
            setModalError(`Stock máximo alcanzado para ${found.nombre} (${found.stock}).`);
            return prev;
          }
          return prev.map((it) =>
            it.productId === found.id ? { ...it, qty: it.qty + 1 } : it
          );
        }
        return [...prev, { productId: found.id, qty: 1 }];
      });
      setExpressOpen(true);
    },
    [
      disabled,
      hardwareCfg.barcode.checkinOnMemberScan,
      hardwareCfg.barcode.minLength,
      hardwareCfg.barcode.playBeepOnScan,
      members,
      onBarcodeMatchedProduct,
      onMemberQrOrBarcodeCheckin,
      products,
    ]
  );

  useEffect(() => {
    if (disabled || typeof window === 'undefined') return undefined;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!hardwareCfg.barcode.autoOpenPosOnScan && hardwareCfg.barcode.checkinOnMemberScan === false) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const activeEl = (document.activeElement as Element | null) || (e.target as Element | null);
      if (isEditableElementForBarcode(activeEl)) {
        bufferRef.current = '';
        return;
      }

      const now = Date.now();
      const maxInterval = Math.max(25, Number(hardwareCfg.barcode.maxIntervalMs) || 50);

      if (e.key === 'Enter') {
        const buffered = bufferRef.current.trim();
        bufferRef.current = '';
        if (buffered.length >= (Number(hardwareCfg.barcode.minLength) || 4)) {
          e.preventDefault();
          if (!hardwareCfg.barcode.connected) {
            saveHardwareConfig({
              barcode: {
                ...hardwareCfg.barcode,
                mode: hardwareCfg.barcode.mode || 'usb',
                connected: true,
                deviceLabel: hardwareCfg.barcode.deviceLabel || 'Escáner HID Activo',
              },
            });
          }
          processBarcodeScan(buffered);
        }
        return;
      }

      if (e.key.length === 1) {
        if (now - lastKeyAtRef.current > maxInterval) {
          bufferRef.current = '';
        }
        bufferRef.current += e.key;
        lastKeyAtRef.current = now;
      }
    };

    const handleSimulatedScan = (ev: Event) => {
      const customEv = ev as CustomEvent<{ code?: string }>;
      const code = customEv?.detail?.code;
      if (code) processBarcodeScan(code);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('gymflow:simulate-barcode', handleSimulatedScan);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('gymflow:simulate-barcode', handleSimulatedScan);
    };
  }, [
    disabled,
    hardwareCfg.barcode.autoOpenPosOnScan,
    hardwareCfg.barcode.maxIntervalMs,
    hardwareCfg.barcode.minLength,
    processBarcodeScan,
  ]);

  const cartDetails = useMemo(() => {
    const productMap = new Map((products || []).map((p) => [p.id, p]));
    return cart
      .map((item) => {
        const prod = productMap.get(item.productId);
        if (!prod) return null;
        return {
          ...prod,
          qty: item.qty,
          subtotal: (Number(prod.precioMXN) || 0) * item.qty,
        };
      })
      .filter((x): x is BarcodeProduct & { qty: number; subtotal: number } => Boolean(x));
  }, [cart, products]);

  const cartTotal = useMemo(
    () => cartDetails.reduce((s, d) => s + d.subtotal, 0),
    [cartDetails]
  );

  const cashReceivedNum = Number(cashReceivedInput) || 0;
  const cashChange =
    paymentMethod === 'Efectivo' && cashReceivedInput !== ''
      ? cashReceivedNum - cartTotal
      : null;

  const updateQty = (productId: string, delta: number, maxStock: number) => {
    setModalError('');
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.productId !== productId) return it;
          const next = Math.min(maxStock, it.qty + delta);
          return next > 0 ? { ...it, qty: next } : null;
        })
        .filter((x): x is { productId: string; qty: number } => Boolean(x))
    );
  };

  const handleCharge = async (andPrint: boolean) => {
    if (isSubmitting || cartDetails.length === 0) return;
    if (!isCashOpen) {
      setModalError('La caja está cerrada. Ábrela antes de cobrar.');
      return;
    }
    if (paymentMethod === 'Efectivo' && cashReceivedInput !== '' && cashReceivedNum < cartTotal) {
      setModalError('El efectivo recibido es menor al total a cobrar.');
      return;
    }

    setIsSubmitting(true);
    setModalError('');
    try {
      const itemsPayload = cartDetails.map((d) => ({
        productId: d.id,
        nombre: d.nombre,
        qty: d.qty,
      }));
      const ok = await onCompleteSale?.({
        items: itemsPayload,
        method: paymentMethod,
      });

      if (ok === false) {
        return;
      }

      if (andPrint) {
        await printThermalTicket(
          {
            type: 'venta',
            gymName: resolveTenantBrandName(gymConfig?.nombreGym),
            turno: currentShift,
            operador: activeUser?.nombre || 'Recepción',
            metodo: paymentMethod,
            items: cartDetails.map((d) => ({
              nombre: d.nombre,
              qty: d.qty,
              precioMXN: d.precioMXN,
              subtotal: d.subtotal,
            })),
            totalMXN: cartTotal,
            efectivoRecibidoMXN:
              paymentMethod === 'Efectivo' && cashReceivedInput !== '' ? cashReceivedNum : undefined,
            cambioMXN: cashChange !== null && cashChange >= 0 ? cashChange : undefined,
          },
          hardwareCfg.printer
        );
      }

      onNotify?.(
        andPrint
          ? `Cobro express e impresión listos: ${formatMXN(cartTotal)}`
          : `Cobro express registrado: ${formatMXN(cartTotal)}`
      );
      setCart([]);
      setCashReceivedInput('');
      setLastScannedLabel('');
      setExpressOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Error al procesar el cobro express.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (unknownBarcode) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-amber-100 p-2 text-amber-900">
                <Barcode className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-neutral-950">
                  Código no registrado
                </h3>
                <p className="text-xs text-neutral-500">
                  La pistola leyó un código sin producto asignado.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUnknownBarcode(null)}
              className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-center font-mono text-base font-black text-neutral-950">
            {unknownBarcode}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setUnknownBarcode(null)}
              className="rounded-xl border border-neutral-300 px-3.5 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-100 cursor-pointer"
            >
              Cerrar
            </button>
            {isAdmin && onRegisterProductWithBarcode ? (
              <button
                type="button"
                onClick={() => {
                  const codeToRegister = unknownBarcode;
                  setUnknownBarcode(null);
                  onRegisterProductWithBarcode(codeToRegister);
                }}
                style={theme?.buttonStyle}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold hover:opacity-90 cursor-pointer"
              >
                <PackagePlus className="h-3.5 w-3.5" />
                Registrar Producto con este Código
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-amber-800">
                Solicita a Admin dar de alta este código en Productos.
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!expressOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-950 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-extrabold">Cobro Rápido (POS Express)</h3>
              <p className="text-[11px] text-neutral-300">
                {lastScannedLabel
                  ? `Último escaneo: ${lastScannedLabel}`
                  : 'Sigue escaneando para sumar más productos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpressOpen(false)}
            aria-label="Cerrar Cobro Express"
            className="rounded-lg p-1.5 text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {!isCashOpen && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-red-900">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 shrink-0" /> Caja cerrada en turno {currentShift}.
              </span>
              {onOpenCashShift && (
                <button
                  type="button"
                  onClick={() => onOpenCashShift({ turno: currentShift, fondoInicialMXN: 500 })}
                  className="rounded-lg bg-neutral-950 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                >
                  Abrir Caja
                </button>
              )}
            </div>
          )}

          {modalError && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          {cartDetails.length === 0 ? (
            <div className="py-6 text-center text-xs text-neutral-500">
              Sin productos escaneados en el carrito.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {cartDetails.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SafeImage
                      src={d.imagenUrl}
                      fallbackLabel={d.nombre}
                      className="h-9 w-9 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-neutral-950 truncate">{d.nombre}</div>
                      <div className="text-[11px] font-mono text-neutral-500">
                        {formatMXN(d.precioMXN)} c/u · Stock: {d.stock}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(d.id, -1, d.stock)}
                      className="rounded-lg border border-neutral-300 bg-white p-1 hover:border-neutral-950 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-mono text-xs font-extrabold">{d.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(d.id, 1, d.stock)}
                      className="rounded-lg border border-neutral-300 bg-white p-1 hover:border-neutral-950 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <span className="w-16 text-right font-mono text-xs font-extrabold text-neutral-950">
                      {formatMXN(d.subtotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(d.id, -d.qty, d.stock)}
                      className="rounded p-1 text-neutral-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Total + Método de Pago */}
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Total a cobrar
              </span>
              <span className="font-mono text-2xl font-black text-neutral-950">
                {formatMXN(cartTotal)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['Efectivo', 'Transferencia'] as const).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaymentMethod(pm)}
                  className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                    paymentMethod === pm
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-300 bg-white text-neutral-700'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>

            {paymentMethod === 'Efectivo' && cartTotal > 0 && (
              <div className="rounded-xl border border-neutral-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="font-semibold text-neutral-700">Efectivo recibido:</label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    placeholder={String(cartTotal)}
                    className="w-28 rounded-lg border border-neutral-300 px-2.5 py-1 text-right font-mono font-bold text-neutral-950"
                  />
                  {cashChange !== null && (
                    <span
                      className={`font-mono font-extrabold ${
                        cashChange >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {cashChange >= 0
                        ? `Cambio: ${formatMXN(cashChange)}`
                        : `Faltan ${formatMXN(Math.abs(cashChange))}`}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-neutral-200 bg-neutral-50 px-5 py-3.5 flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={!isCashOpen || cartDetails.length === 0 || isSubmitting}
            onClick={() => handleCharge(false)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white py-2.5 text-xs font-extrabold text-neutral-950 hover:border-neutral-950 disabled:opacity-40 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            Solo Cobrar
          </button>
          <button
            type="button"
            disabled={!isCashOpen || cartDetails.length === 0 || isSubmitting}
            onClick={() => handleCharge(true)}
            style={theme?.buttonStyle}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold disabled:opacity-40 hover:opacity-90 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            Cobrar e Imprimir Ticket
          </button>
        </div>
      </div>
    </div>
  );
}

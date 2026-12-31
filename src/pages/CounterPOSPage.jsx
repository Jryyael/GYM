import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Minus,
  Pencil,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { PAYMENT_METHODS } from '../data/mockData';
import { buildDailySalesHistory } from '../services/gymApi';
import { findProductByBarcode } from '../components/GlobalBarcodePOSListener';
import {
  loadHardwareConfig,
  playHardwareTone,
  saveHardwareConfig,
} from '../services/hardwareConfigStore';
import { printThermalTicket } from '../services/thermalPrinterService';
import {
  addDaysISO,
  computeMembershipExpiryISO,
  getMexicoDateString,
  getPlanDisciplineLabel,
  normalizeMembershipPlans,
  resolveMembershipPlan,
  toISODate,
} from '../utils/memberEnrich';
import { formatMXN, roundMoney } from '../utils/storage';
import ProductCategoryBadge, {
  PRODUCT_CATEGORY_OPTIONS,
  getCategoryDisplayLabel,
  resolveProductCategoryKey,
} from '../components/ProductCategoryBadge';
import ProductFormModal from '../components/ProductFormModal';

export default function CounterPOSPage({
  products,
  inventoryMovements = [],
  transactions = [],
  shiftHistory = [],
  externalCart,
  onExternalCartChange,
  theme,
  gymName = 'BLACK HORSE',
  gymConfig = null,
  membershipPlans = null,
  embedded = false,
  hideSubTabs = false,
  currentShift = 'Matutino',
  isCashOpen = true,
  onGoToOpenCash,
  isAdmin = true,
  initialPosTab,
  onClearInitialPosTab,
  onSaveProduct,
  onDeleteProduct,
  onCompleteSale,
  onSubmitPhysicalCount,
  onRegisterPurchaseOrExpense,
}) {
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState(null);
  const [deletingProdId, setDeletingProdId] = useState(null);
  const [editCatalogMode, setEditCatalogMode] = useState(false);
  const [posTab, setPosTab] = useState(initialPosTab || 'ventas');
  const [movFilter, setMovFilter] = useState('Todos');
  const [movSearch, setMovSearch] = useState('');
  const [restockProductId, setRestockProductId] = useState(products[0]?.id || '');
  const [restockQty, setRestockQty] = useState(10);
  const [restockUnitCost, setRestockUnitCost] = useState(
    () => products[0]?.costoMXN || 25
  );
  const [restockMethod, setRestockMethod] = useState('Efectivo');
  const [restockConcept, setRestockConcept] = useState('');
  const [isSavingRestock, setIsSavingRestock] = useState(false);
  const [category, setCategory] = useState('Todo');
  const [localCart, setLocalCart] = useState([]);
  const [cart, setCartAlias] = [
    externalCart !== undefined ? externalCart : localCart,
    onExternalCartChange || setLocalCart,
  ];
  const setCart = setCartAlias;
  const [paymentMethod, setPaymentMethod] = useState('Efectivo');
  const [cashReceivedInput, setCashReceivedInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const checkoutLockRef = useRef(false);
  const handleCheckoutRef = useRef(null);
  const [lastReceipt, setLastReceipt] = useState(null);
  const [posFeedback, setPosFeedback] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [posScanQuery, setPosScanQuery] = useState('');
  const [scanFlashMsg, setScanFlashMsg] = useState('');
  const [autoPrintTicket, setAutoPrintTicket] = useState(() =>
    Boolean(loadHardwareConfig()?.printer?.autoPrintOnCheckout)
  );
  const posScanInputRef = useRef(null);

  // Physical Closing Count state
  const [onlyDrinksFilter, setOnlyDrinksFilter] = useState(false);
  const [physicalInputs, setPhysicalInputs] = useState({});
  const [countError, setCountError] = useState('');
  const [isSavingCount, setIsSavingCount] = useState(false);

  // Daily Sales History state
  const [expandedSalesDay, setExpandedSalesDay] = useState(() => toISODate());

  useEffect(() => {
    if (hideSubTabs) {
      setPosTab('ventas');
      if (initialPosTab) onClearInitialPosTab?.();
      return;
    }
    if (initialPosTab) {
      setPosTab(initialPosTab === 'inventario' && !isAdmin ? 'ventas' : initialPosTab);
      onClearInitialPosTab?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPosTab, isAdmin, hideSubTabs]);

  const visibleCategories = useMemo(
    () => [{ id: 'Todo', label: 'Todo' }, ...PRODUCT_CATEGORY_OPTIONS],
    []
  );

  useEffect(() => {
    if (posTab === 'ventas' && !showProductModal) {
      const id = setTimeout(() => {
        try {
          posScanInputRef.current?.focus();
        } catch {}
      }, 60);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [posTab, showProductModal]);

  const activeProducts = useMemo(
    () => (products || []).filter((p) => p && p.is_active !== false && p.activo !== false),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = String(posScanQuery || '').trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (category !== 'Todo' && resolveProductCategoryKey(p.categoria, p.nombre) !== category) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.nombre || ''} ${p.barcode || ''} ${p.sku || ''} ${p.categoria || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeProducts, category, posScanQuery]);

  const handlePosBarcodeSubmit = (rawCode) => {
    const code = String(rawCode || posScanQuery || '').trim();
    if (!code) return;
    const exact = findProductByBarcode(activeProducts, code);
    const match =
      exact ||
      (filteredProducts.length === 1 && code.length >= 3 ? filteredProducts[0] : null);
    if (!match) {
      playHardwareTone('scan_unknown');
      setScanFlashMsg(`Código no encontrado: ${code}`);
      setTimeout(() => setScanFlashMsg(''), 2600);
      return;
    }
    if ((Number(match.stock) || 0) <= 0) {
      playHardwareTone('scan_unknown');
      setScanFlashMsg(`${match.nombre} está agotado (stock 0).`);
      setTimeout(() => setScanFlashMsg(''), 2600);
      setPosScanQuery('');
      return;
    }
    addToCart(match);
    playHardwareTone('scan_ok');
    setScanFlashMsg(`+1 ${match.nombre} agregado (${formatMXN(match.precioMXN)})`);
    setPosScanQuery('');
    setTimeout(() => setScanFlashMsg(''), 2000);
    setTimeout(() => {
      try {
        posScanInputRef.current?.focus();
      } catch {}
    }, 10);
  };

  const lowStockCount = useMemo(() => {
    return activeProducts.filter((p) => Number(p.stock) <= Number(p.stockMinimo ?? 5)).length;
  }, [activeProducts]);

  const filteredInventoryMovements = useMemo(() => {
    const q = String(movSearch || '').trim().toLowerCase();
    return (inventoryMovements || []).filter((m) => {
      if (movFilter !== 'Todos' && m.tipo !== movFilter) return false;
      if (!q) return true;
      return `${m.productoNombre || ''} ${m.usuario || ''} ${m.referenciaId || ''} ${m.detalle || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [inventoryMovements, movFilter, movSearch]);

  const dailySales = useMemo(
    () => buildDailySalesHistory({ transactions, shiftHistory }),
    [transactions, shiftHistory]
  );

  const countProducts = useMemo(() => {
    const isDrinkCategory = (product) =>
      ['agua', 'energetica', 'electrolitos'].includes(
        resolveProductCategoryKey(product?.categoria, product?.nombre)
      );
    const ordered = [...activeProducts].sort((a, b) => {
      const aDrink = isDrinkCategory(a) ? 0 : 1;
      const bDrink = isDrinkCategory(b) ? 0 : 1;
      return aDrink - bDrink;
    });
    return ordered.filter((p) => (onlyDrinksFilter ? isDrinkCategory(p) : true));
  }, [activeProducts, onlyDrinksFilter]);

  const countPreview = useMemo(() => {
    let missingUnits = 0;
    let totalMXN = 0;
    let hasExceeded = false;

    const rows = countProducts.map((p) => {
      const expected = Number(p.stock) || 0;
      const rawVal = physicalInputs[p.id];
      const physical =
        rawVal === undefined || rawVal === '' ? expected : Math.max(0, Math.round(Number(rawVal) || 0));
      if (physical > expected) hasExceeded = true;
      const diff = Math.max(0, expected - physical);
      const subtotal = diff * p.precioMXN;
      missingUnits += diff;
      totalMXN += subtotal;
      return { product: p, expected, physical, diff, subtotal, exceeded: physical > expected };
    });

    return { rows, missingUnits, totalMXN, hasExceeded };
  }, [countProducts, physicalInputs]);

  const handleSavePhysicalCount = (e) => {
    e.preventDefault();
    if (isSavingCount || !onSubmitPhysicalCount) return;
    if (countPreview.hasExceeded) {
      setCountError(
        'La cantidad física no puede superar al stock esperado en conteo de cierre; registra entradas en el módulo de Compras.'
      );
      return;
    }

    setCountError('');
    setIsSavingCount(true);
    setTimeout(() => {
      const payload = countPreview.rows.map((r) => ({
        productId: r.product.id,
        cantidadFisica: r.physical,
      }));
      onSubmitPhysicalCount(payload);
      setPhysicalInputs({});
      setIsSavingCount(false);
    }, 180);
  };

  useEffect(() => {
    const latestMembership = [...(cart || [])]
      .reverse()
      .find((it) => (it?.type === 'membership' || it?.isMembership) && (it?.paymentMethod || it?.metodo));
    const resolvedMethod = latestMembership?.paymentMethod || latestMembership?.metodo;
    if (resolvedMethod && PAYMENT_METHODS.includes(resolvedMethod)) {
      setPaymentMethod(resolvedMethod);
    }
  }, [cart]);

  const activeMembershipPlans = useMemo(
    () =>
      normalizeMembershipPlans(
        membershipPlans || gymConfig?.membershipPlans,
        gymConfig?.preciosPlanes
      ),
    [membershipPlans, gymConfig?.membershipPlans, gymConfig?.preciosPlanes]
  );

  const cartDetails = useMemo(() => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    const todayMex = getMexicoDateString();
    return cart
      .map((item) => {
        const prod = productMap.get(item.productId);
        const isMembershipItem = item.type === 'membership' || Boolean(item.isMembership);
        if (!prod && !(isMembershipItem || (item.nombre && (item.amount !== undefined || item.precioMXN !== undefined)))) {
          return null;
        }
        if (!prod && isMembershipItem) {
          const rawPlan = item.planName || item.planId || 'Mensualidad General';
          const matchedPlan = resolveMembershipPlan(rawPlan, activeMembershipPlans);
          const resolvedPlanName = matchedPlan?.name || rawPlan;
          const catalogPlanPrice = Number(matchedPlan?.price ?? item.amount ?? item.precioMXN) || 0;
          const rawUnitPrice = item.amount ?? item.precioMXN;
          const unitPrice = isAdmin
            ? rawUnitPrice !== undefined && rawUnitPrice !== ''
              ? Number(rawUnitPrice) || 0
              : catalogPlanPrice
            : catalogPlanPrice;
          const durationDays =
            Number(matchedPlan?.duration_days) || Number(item.durationDays) || 30;
          const rawCurrentExpiry = String(
            item.memberData?.expiry_date || item.memberData?.fechaVencimiento || ''
          )
            .trim()
            .slice(0, 10);
          const cleanExplicitStart = String(item.startDate || '').trim().slice(0, 10);
          const baseISO = /^\d{4}-\d{2}-\d{2}$/.test(cleanExplicitStart)
            ? cleanExplicitStart
            : todayMex;
          const hasFutureCurrentExpiry = Boolean(
            !item.isNewMember &&
              /^\d{4}-\d{2}-\d{2}$/.test(rawCurrentExpiry) &&
              rawCurrentExpiry > todayMex
          );
          const estimatedExpiry = computeMembershipExpiryISO(
            baseISO,
            resolvedPlanName,
            durationDays,
            activeMembershipPlans
          );
          const memberLabel =
            item.memberName || item.memberData?.nombre || item.memberData?.name || 'Socio';
          return {
            id: item.productId,
            type: 'membership',
            isMembership: true,
            isNewMember: Boolean(item.isNewMember),
            pendingMembership: Boolean(item.pendingMembership ?? true),
            memberId: item.memberId || item.memberData?.id || null,
            memberName: memberLabel,
            memberData: item.memberData || null,
            planId: matchedPlan?.id || resolvedPlanName,
            planName: resolvedPlanName,
            planLabel: resolvedPlanName,
            matchedPlan,
            catalogPlanPrice,
            manualPriceEdited:
              Boolean(item.manualPriceEdited) ||
              (isAdmin && Math.abs(unitPrice - catalogPlanPrice) >= 0.01),
            durationDays,
            startDate: baseISO,
            rawCurrentExpiry,
            hasFutureCurrentExpiry,
            estimatedExpiry,
            nombre: item.nombre || `Membresía ${resolvedPlanName} - ${memberLabel}`,
            precioMXN: unitPrice,
            amount: unitPrice,
            rawAmountInput:
              item.rawAmountInput !== undefined
                ? item.rawAmountInput
                : String(unitPrice || ''),
            stock: 1,
            paymentMethod: item.paymentMethod || item.metodo,
            metodo: item.metodo || item.paymentMethod,
            qty: 1,
            subtotal: roundMoney(unitPrice),
          };
        }

        const unitPrice = prod ? Number(prod.precioMXN) || 0 : Number(item.amount ?? item.precioMXN) || 0;
        const base = prod
          ? { ...prod, type: 'product', isMembership: false }
          : {
              id: item.productId,
              type: item.type || 'product',
              isMembership: false,
              pendingMembership: Boolean(item.pendingMembership ?? false),
              memberId: item.memberId || item.memberData?.id || null,
              memberName: item.memberName || item.memberData?.nombre || item.memberData?.name || undefined,
              memberData: item.memberData || null,
              planId: item.planId || item.planName || '',
              planName: item.planName || item.planId || '',
              durationDays: item.durationDays ?? null,
              nombre: item.nombre,
              precioMXN: unitPrice,
              amount: unitPrice,
              stock: Number(item.stock) || 99,
              paymentMethod: item.paymentMethod || item.metodo,
              metodo: item.metodo || item.paymentMethod,
            };
        const qty = Math.max(1, Number(item.qty) || 1);
        return {
          ...base,
          qty,
          subtotal: roundMoney((Number(base.precioMXN) || 0) * qty),
        };
      })
      .filter(Boolean);
  }, [cart, products, activeMembershipPlans, isAdmin]);

  const updateCartMembershipPlan = (cartProductId, nextPlan) => {
    if (!nextPlan) return;
    const nextPrice = Number(nextPlan.price) || 1;
    setCart((prev) =>
      prev.map((it) => {
        if (it.productId !== cartProductId) return it;
        const mName = it.memberName || it.memberData?.nombre || it.memberData?.name || 'Socio';
        return {
          ...it,
          planId: nextPlan.id || nextPlan.name,
          planName: nextPlan.name,
          planLabel: nextPlan.name,
          durationDays: nextPlan.duration_days || 30,
          amount: nextPrice,
          precioMXN: nextPrice,
          rawAmountInput: String(nextPrice),
          manualPriceEdited: false,
          qty: 1,
          nombre: `Membresía ${nextPlan.name} - ${mName}`,
        };
      })
    );
  };

  const updateCartMembershipStartDate = (cartProductId, nextDateISO) => {
    const cleanISO = String(nextDateISO || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanISO)) return;
    setCart((prev) =>
      prev.map((it) =>
        it.productId === cartProductId ? { ...it, startDate: cleanISO } : it
      )
    );
  };

  const updateCartMembershipPrice = (cartProductId, rawInput) => {
    if (!isAdmin) return;
    setCart((prev) =>
      prev.map((it) => {
        if (it.productId !== cartProductId) return it;
        const cleanStr = String(rawInput ?? '').replace(/[^\d.]/g, '');
        const parsed = cleanStr === '' ? 0 : Math.round((Number(cleanStr) || 0) * 100) / 100;
        return {
          ...it,
          rawAmountInput: cleanStr,
          amount: parsed,
          precioMXN: parsed,
          manualPriceEdited: true,
          qty: 1,
        };
      })
    );
  };

  const cartTotal = useMemo(
    () => roundMoney(cartDetails.reduce((sum, item) => sum + item.subtotal, 0)),
    [cartDetails]
  );
  const cashReceivedNum = Number(cashReceivedInput) || 0;
  const posChangeDue =
    paymentMethod === 'Efectivo' && cashReceivedInput !== ''
      ? roundMoney(cashReceivedNum - cartTotal)
      : null;

  const addToCart = (product) => {
    if (product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map((i) =>
          i.productId === product.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { productId: product.id, qty: 1 }];
    });
  };

  const updateCartQty = (productId, delta, maxStock = 99) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.productId !== productId) return i;
          if (i.type === 'membership' || i.isMembership) {
            return { ...i, qty: 1 };
          }
          const next = Math.min(maxStock, i.qty + delta);
          return next > 0 ? { ...i, qty: next } : null;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (productId) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  const resolveMembershipTicketMeta = (itemsList = []) => {
    const firstMembership = (Array.isArray(itemsList) ? itemsList : []).find(
      (it) => it?.isMembership || it?.type === 'membership'
    );
    if (!firstMembership) {
      return { firstMembership: null, socioNombre: undefined, fechaVencimiento: undefined };
    }
    const todayISO = getMexicoDateString();
    const cleanExplicitStart = String(firstMembership.startDate || '').trim().slice(0, 10);
    const baseISO = /^\d{4}-\d{2}-\d{2}$/.test(cleanExplicitStart)
      ? cleanExplicitStart
      : todayISO;
    const fechaVencimiento = computeMembershipExpiryISO(
      baseISO,
      firstMembership.planName || firstMembership.planId || 'Mensualidad General',
      firstMembership.durationDays || null,
      activeMembershipPlans
    );
    const socioNombre =
      firstMembership.memberName ||
      firstMembership.memberData?.nombre ||
      firstMembership.memberData?.name ||
      undefined;
    return { firstMembership, socioNombre, fechaVencimiento };
  };

  /** Imprime un ticket térmico limpio usando el motor dual ESC/POS Bluetooth o USB/Sistema. */
  const handlePrintTicket = async (receiptOverride = null) => {
    const meta = resolveMembershipTicketMeta(receiptOverride?.items || cartDetails || []);
    const firstMembership = meta.firstMembership;
    const resolvedExpiry = receiptOverride?.fechaVencimiento || meta.fechaVencimiento;
    const resolvedSocioNombre = receiptOverride?.socioNombre || meta.socioNombre;
    const receipt =
      receiptOverride ||
      (cartDetails.length > 0
        ? {
            items: cartDetails.map((d) => ({
              nombre: d.nombre,
              qty: d.qty,
              precioMXN: d.precioMXN,
              subtotal: d.subtotal,
            })),
            totalMXN: cartTotal,
            method: paymentMethod,
            turno: currentShift,
            fecha: toISODate(),
            hora: new Date().toLocaleTimeString('es-MX', {
              timeZone: 'America/Mexico_City',
              hour: '2-digit',
              minute: '2-digit',
            }),
            socioNombre: resolvedSocioNombre,
            fechaVencimiento: resolvedExpiry,
          }
        : lastReceipt);

    if (!receipt || !Array.isArray(receipt.items) || receipt.items.length === 0) return;

    try {
      const res = await printThermalTicket({
        type: firstMembership || receipt.socioNombre ? 'membresia' : 'venta',
        gymName,
        turno: receipt.turno || currentShift,
        metodo: receipt.method || paymentMethod,
        fecha: receipt.fecha,
        hora: receipt.hora,
        socioNombre: receipt.socioNombre || resolvedSocioNombre,
        fechaVencimiento: receipt.fechaVencimiento || resolvedExpiry,
        efectivoRecibidoMXN: receipt.efectivoRecibidoMXN,
        cambioMXN: receipt.cambioMXN,
        items: receipt.items,
        totalMXN: receipt.totalMXN,
      });
      if (res?.message) setPosFeedback(res.message);
    } catch {
      if (typeof window !== 'undefined') window.print?.();
    }
  };

  const toggleAutoPrint = (checked) => {
    setAutoPrintTicket(checked);
    const prev = loadHardwareConfig();
    saveHardwareConfig({
      ...prev,
      printer: { ...prev.printer, autoPrintOnCheckout: checked },
    });
  };

  const handleCheckout = () => {
    if (checkoutLockRef.current || isSubmitting || cartDetails.length === 0 || !isCashOpen) return;
    const invalidMembership = cartDetails.find(
      (d) => d.isMembership && (!Number.isFinite(Number(d.precioMXN)) || Number(d.precioMXN) < 1)
    );
    if (invalidMembership) {
      setPosFeedback('Ingresa un monto válido (mínimo $1 MXN) para la membresía antes de cobrar.');
      return;
    }
    checkoutLockRef.current = true;
    setIsSubmitting(true);
    setPosFeedback('');

    setTimeout(() => {
      const ticketMeta = resolveMembershipTicketMeta(cartDetails);
      const snapshot = {
        items: cartDetails.map((d) => ({
          productId: d.id,
          type: d.type || (d.isMembership ? 'membership' : 'product'),
          isMembership: Boolean(d.isMembership),
          memberId: d.memberId,
          memberName: d.memberName,
          memberData: d.memberData,
          planId: d.planId,
          planName: d.planName,
          durationDays: d.durationDays ?? null,
          amount: d.precioMXN,
          paymentMethod,
          nombre: d.nombre,
          qty: d.qty,
          precioMXN: d.precioMXN,
          subtotal: d.subtotal,
        })),
        totalMXN: cartTotal,
        method: paymentMethod,
        efectivoRecibidoMXN:
          paymentMethod === 'Efectivo' && cashReceivedInput !== '' ? cashReceivedNum : undefined,
        cambioMXN: posChangeDue !== null && posChangeDue >= 0 ? posChangeDue : undefined,
        socioNombre: ticketMeta.socioNombre,
        fechaVencimiento: ticketMeta.fechaVencimiento,
        turno: currentShift,
        fecha: toISODate(),
        hora: new Date().toLocaleTimeString('es-MX', {
          timeZone: 'America/Mexico_City',
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      try {
        onCompleteSale({
          items: snapshot.items.map((it) => ({
            productId: it.productId,
            type: it.type,
            isMembership: it.isMembership,
            memberId: it.memberId,
            memberData: it.memberData,
            planId: it.planId,
            planName: it.planName,
            planLabel: it.planLabel || it.planName,
            durationDays: it.durationDays ?? null,
            startDate: it.startDate || '',
            amount: it.amount,
            paymentMethod: it.paymentMethod,
            nombre: it.nombre,
            qty: it.isMembership ? 1 : it.qty,
          })),
          method: paymentMethod,
        });
        setLastReceipt(snapshot);
        setCart([]);
        setCashReceivedInput('');
        setPosFeedback(`Cobro confirmado (${formatMXN(snapshot.totalMXN)}). Lista para imprimir ticket.`);
        if (autoPrintTicket) {
          handlePrintTicket(snapshot);
        }
        setTimeout(() => {
          try {
            posScanInputRef.current?.focus();
          } catch {}
        }, 40);
      } catch (err) {
        setPosFeedback(err?.message || 'No se pudo completar la venta.');
      } finally {
        setTimeout(() => {
          checkoutLockRef.current = false;
          setIsSubmitting(false);
        }, 350);
      }
    }, 150);
  };
  handleCheckoutRef.current = handleCheckout;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'F2') return;
      e.preventDefault();
      if (showProductModal) return;
      if (typeof document !== 'undefined' && document.querySelector('[role="dialog"]')) return;
      if (posTab !== 'ventas' || !isCashOpen) return;
      if (!Array.isArray(cartDetails) || cartDetails.length === 0 || cartTotal <= 0) return;
      if (isSubmitting || checkoutLockRef.current) return;
      handleCheckoutRef.current?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showProductModal, posTab, isCashOpen, cartDetails, cartTotal, isSubmitting]);

  const handleRestockSubmit = async (e) => {
    e.preventDefault();
    if (isSavingRestock) return;
    if (!isCashOpen) {
      setPosFeedback('La caja está cerrada. Abre un turno primero para surtir inventario.');
      return;
    }
    const target = products.find((p) => p.id === restockProductId) || products[0];
    if (!target) {
      setPosFeedback('Selecciona un producto válido para rellenar.');
      return;
    }
    const qty = Math.max(1, Math.round(Number(restockQty) || 0));
    const unitCost = Math.max(0, Number(restockUnitCost) || 0);
    setIsSavingRestock(true);
    setPosFeedback('');
    try {
      if (onRegisterPurchaseOrExpense) {
        if (unitCost <= 0) {
          throw new Error('Ingresa un costo unitario mayor a $0.');
        }
        await onRegisterPurchaseOrExpense({
          productId: target.id,
          concepto: restockConcept.trim() || `Relleno inventario: ${target.nombre} (+${qty})`,
          cantidad: qty,
          costoUnitarioMXN: unitCost,
          metodo: restockMethod,
        });
        setPosFeedback(`Inventario surtido: +${qty} ${target.nombre} (-${formatMXN(qty * unitCost)} en ${restockMethod}).`);
      } else if (onSaveProduct) {
        await onSaveProduct({
          ...target,
          stock: (Number(target.stock) || 0) + qty,
          ...(unitCost > 0 ? { costoMXN: unitCost } : {}),
          _movementType: 'Entrada de producto',
          _addedUnits: qty,
        });
        setPosFeedback(`Inventario actualizado: +${qty} ${target.nombre}.`);
      }
      setRestockConcept('');
    } catch (err) {
      setPosFeedback(err?.message || 'No se pudo rellenar el inventario.');
    } finally {
      setIsSavingRestock(false);
    }
  };

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-3 text-zinc-900">
      {!hideSubTabs && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ventas', label: 'Mostrador' },
              { id: 'conteo', label: 'Conteo de Cierre' },
              { id: 'historial', label: 'Historial de Ventas' },
              { id: 'inventario', label: 'Rellenar Inventario' },
            ].map((t) => {
              const isActive = posTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPosTab(t.id)}
                  className={`w-auto whitespace-nowrap px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#E10600] text-white shadow-xs'
                      : 'bg-slate-50 text-zinc-700 hover:text-zinc-900 border border-zinc-200'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditCatalogMode((prev) => !prev);
                    setConfirmDeleteProdId(null);
                  }}
                  className={`w-auto whitespace-nowrap inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    editCatalogMode
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                  {editCatalogMode ? 'Listo' : 'Editar catálogo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setShowProductModal(true);
                  }}
                  className="w-auto whitespace-nowrap inline-flex items-center gap-1 rounded-lg bg-[#E10600] px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nuevo Producto
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {!isCashOpen && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-red-800">
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-[#E10600]" />
            La caja está cerrada. Debes abrir un turno antes de cobrar ventas en mostrador.
          </span>
          {onGoToOpenCash && (
            <button
              type="button"
              onClick={onGoToOpenCash}
              className="whitespace-nowrap rounded-lg bg-[#E10600] px-3 py-1.5 text-xs font-black text-white hover:bg-red-700 cursor-pointer"
            >
              Ir a Abrir Caja
            </button>
          )}
        </div>
      )}

      {isAdmin && posTab === 'conteo' ? (
        <form
          onSubmit={handleSavePhysicalCount}
          className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-neutral-950">
                Conteo de cierre (¿Cuántas quedaron?)
              </h2>
              <p className="text-sm text-neutral-600">
                Compara el stock esperado en sistema contra la cantidad física real al cierre. Las
                unidades faltantes se descuentan de stock y se suman al corte actual en efectivo.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOnlyDrinksFilter((prev) => !prev)}
              className={`shrink-0 rounded-xl border px-3.5 py-2 text-sm font-semibold transition cursor-pointer self-start ${
                onlyDrinksFilter
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-neutral-300 bg-white text-neutral-800 hover:border-neutral-950'
              }`}
            >
              {onlyDrinksFilter ? 'Mostrando: Solo Bebidas / Aguas' : 'Filtrar: Solo Bebidas / Aguas'}
            </button>
          </div>

          {countError && (
            <div className="rounded-xl border border-neutral-950 bg-neutral-100 px-4 py-3 text-sm font-semibold text-neutral-950">
              {countError}
            </div>
          )}

          {/* Tarjetas Móvil Conteo de Cierre */}
          <div className="md:hidden space-y-3">
            {countPreview.rows.map(({ product: p, expected, physical, diff, subtotal, exceeded }) => (
              <div
                key={`mob-cnt-${p.id}`}
                className="rounded-xl border border-neutral-200 bg-white p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <ProductCategoryBadge
                    category={p.categoria}
                    customImage={p.imagenUrl}
                    productName={p.nombre}
                    className="h-11 w-11 rounded-xl shrink-0"
                    iconClassName="h-6 w-6"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-neutral-950 truncate">{p.nombre}</div>
                    <div className="text-xs text-neutral-500">
                      Esperado: <strong className="font-mono">{expected}</strong> {p.unidad}(s) ·{' '}
                      {formatMXN(p.precioMXN)} c/u
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-neutral-100">
                  <input
                    type="number"
                    min={0}
                    max={expected}
                    value={physicalInputs[p.id] ?? expected}
                    onChange={(e) => {
                      setCountError('');
                      setPhysicalInputs((prev) => ({ ...prev, [p.id]: e.target.value }));
                    }}
                    aria-label={`Cantidad física móvil de ${p.nombre}`}
                    className={`w-28 min-h-[44px] rounded-xl border px-3 py-2 text-base font-mono font-bold text-neutral-950 focus:outline-none ${
                      exceeded
                        ? 'border-neutral-950 bg-neutral-100'
                        : 'border-neutral-300 bg-white focus:border-neutral-950'
                    }`}
                  />
                  <div className="text-right">
                    {exceeded ? (
                      <span className="text-xs font-bold text-neutral-950">
                        Supera esperado ({expected})
                      </span>
                    ) : diff > 0 ? (
                      <span className="inline-flex items-center rounded-lg border border-neutral-950 bg-neutral-950 px-2.5 py-1 text-xs font-bold text-white font-mono">
                        {diff} sin reg. · +{formatMXN(subtotal)}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-neutral-500">Cuadra ($0)</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tabla Escritorio Conteo de Cierre */}
          <div className="hidden md:block overflow-x-auto border border-neutral-200 rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">Stock esperado en sistema</th>
                  <th className="py-3 px-4">Cantidad física real que quedó</th>
                  <th className="py-3 px-4">Diferencia / Importe a caja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-sm">
                {countPreview.rows.map(({ product: p, expected, physical, diff, subtotal, exceeded }) => (
                  <tr key={p.id} className="bg-white">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <ProductCategoryBadge
                          category={p.categoria}
                          customImage={p.imagenUrl}
                          productName={p.nombre}
                          className="h-10 w-10 rounded-xl shrink-0"
                          iconClassName="h-6 w-6"
                        />
                        <div className="min-w-0">
                          <div className="text-base font-bold text-neutral-950">{p.nombre}</div>
                          <div className="text-xs text-neutral-500">
                            {getCategoryDisplayLabel(p.categoria, p.nombre)} · {formatMXN(p.precioMXN)} c/u
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-base font-bold text-neutral-900">
                      {expected} {p.unidad}(s)
                    </td>
                    <td className="py-3.5 px-4">
                      <input
                        type="number"
                        min={0}
                        max={expected}
                        value={physicalInputs[p.id] ?? expected}
                        onChange={(e) => {
                          setCountError('');
                          setPhysicalInputs((prev) => ({ ...prev, [p.id]: e.target.value }));
                        }}
                        aria-label={`Cantidad física de ${p.nombre}`}
                        className={`w-28 rounded-xl border px-3 py-2 text-base font-mono font-bold text-neutral-950 focus:outline-none ${
                          exceeded
                            ? 'border-neutral-950 bg-neutral-100'
                            : 'border-neutral-300 bg-white focus:border-neutral-950'
                        }`}
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      {exceeded ? (
                        <span className="text-xs font-bold text-neutral-950">
                          Supera esperado ({expected})
                        </span>
                      ) : diff > 0 ? (
                        <span className="inline-flex items-center rounded-lg border border-neutral-950 bg-neutral-950 px-3 py-1 text-xs font-bold text-white font-mono">
                          {diff} sin registrar · +{formatMXN(subtotal)}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-neutral-500">
                          Cuadra exacto ($0)
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-neutral-700">
                Unidades vendidas sin registrar:{' '}
                <strong className="font-mono text-neutral-950">{countPreview.missingUnits}</strong>
              </div>
              <div className="text-base font-extrabold text-neutral-950 font-mono">
                Total a sumar al corte (Efectivo): +{formatMXN(countPreview.totalMXN)}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingCount || countPreview.hasExceeded}
              style={theme.buttonStyle}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50 hover:opacity-90 transition cursor-pointer"
            >
              {isSavingCount ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Procesando...</span>
                </>
              ) : (
                'Guardar conteo de cierre'
              )}
            </button>
          </div>
        </form>
      ) : isAdmin && posTab === 'historial' ? (
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-neutral-950">
              Historial Diario de Ventas (Bebidas, Scoops y Guías/Visitas)
            </h2>
            <p className="text-sm text-neutral-600">
              Resumen consolidado por día desde Hoy hacia atrás con detalle expandible de cada
              venta y pase.
            </p>
          </div>

          {dailySales.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-8 text-center text-sm text-neutral-500">
              Aún no hay ventas diarias registradas.
            </div>
          ) : (
            <div className="space-y-3.5">
              {dailySales.map((day) => {
                const today = toISODate();
                const yesterday = addDaysISO(today, -1);
                const twoDaysAgo = addDaysISO(today, -2);
                const label =
                  day.fechaISO === today
                    ? 'Hoy · En curso'
                    : day.fechaISO === yesterday
                    ? 'Ayer'
                    : day.fechaISO === twoDaysAgo
                    ? 'Antier'
                    : day.fechaISO;
                const isExpanded = expandedSalesDay === day.fechaISO;

                return (
                  <article
                    key={day.fechaISO}
                    className={`rounded-2xl border overflow-hidden ${
                      day.isOpen ? 'border-neutral-950 bg-white' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <div className="p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase ${
                              day.isOpen
                                ? 'bg-neutral-950 text-white'
                                : 'border border-neutral-300 bg-neutral-100 text-neutral-900'
                            }`}
                          >
                            {label}
                          </span>
                          <span className="font-mono text-sm font-bold text-neutral-900">
                            {day.fechaISO}
                          </span>
                        </div>

                        <div className="font-mono text-xl font-extrabold text-neutral-950">
                          Total: {formatMXN(day.productosTotalMXN + day.passesTotalMXN)}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
                            <span>Bebidas, Scoops y Productos</span>
                            <span className="font-mono text-sm font-extrabold text-neutral-950">
                              {formatMXN(day.productosTotalMXN)}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-neutral-900 leading-relaxed">
                            {day.productosResumen}
                          </p>
                        </div>

                        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-1">
                          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-500">
                            <span>Guías / Visitas / Pases</span>
                            <span className="font-mono text-sm font-extrabold text-neutral-950">
                              {formatMXN(day.passesTotalMXN)}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-neutral-900">
                            {day.passesCount}{' '}
                            {day.passesCount === 1
                              ? 'pase / visita vendida'
                              : 'pases / visitas vendidas'}
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSalesDay(isExpanded ? null : day.fechaISO)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                        >
                          {isExpanded
                            ? 'Ocultar detalle'
                            : `Ver detalle (${day.detalles.length} ventas)`}
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-neutral-200 bg-neutral-50 px-5 py-4">
                        <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white overflow-hidden">
                          {day.detalles.map((d) => (
                            <div
                              key={d.id}
                              className="px-4 py-3 flex items-center justify-between gap-2 text-sm"
                            >
                              <div>
                                <div className="font-semibold text-neutral-950">{d.concepto}</div>
                                <div className="text-xs text-neutral-500">
                                  {d.hora || 'Turno'} · {d.origen} · {d.metodo}
                                </div>
                              </div>
                              <span className="font-mono font-bold text-neutral-950 shrink-0">
                                +{formatMXN(d.montoMXN)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : posTab === 'inventario' ? (
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
          {/* Rellenar Inventario (Surtido Exacto + Descuento de Caja) */}
          <form
            onSubmit={handleRestockSubmit}
            className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-neutral-950">
                  Rellenar Inventario (Entradas por Surtido)
                </h2>
                <p className="text-xs text-neutral-600">
                  Ingresa la cantidad exacta que entra a stock y su costo para registrarlo automáticamente en Caja.
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-neutral-700">
                Total: {formatMXN((Math.max(0, Number(restockQty) || 0) * Math.max(0, Number(restockUnitCost) || 0)))}
              </span>
            </div>

            {posFeedback && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                {posFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Producto
                </label>
                <select
                  value={restockProductId}
                  onChange={(e) => {
                    setRestockProductId(e.target.value);
                    const hit = products.find((p) => p.id === e.target.value);
                    if (hit?.costoMXN) setRestockUnitCost(hit.costoMXN);
                  }}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-950"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} (Stock: {p.stock})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Cantidad (+)
                </label>
                <input
                  type="number"
                  min={1}
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-mono font-bold text-neutral-950"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Costo c/u ($)
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.5"
                  value={restockUnitCost}
                  onChange={(e) => setRestockUnitCost(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-mono font-bold text-neutral-950"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                  Pago
                </label>
                <select
                  value={restockMethod}
                  onChange={(e) => setRestockMethod(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-semibold text-neutral-950"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={!isCashOpen || isSavingRestock}
                  style={theme?.buttonStyle}
                  className="w-full rounded-xl py-2 px-3 text-xs font-extrabold disabled:opacity-40 hover:opacity-90 cursor-pointer"
                >
                  {isSavingRestock ? 'Guardando...' : 'Guardar Entrada'}
                </button>
              </div>
            </div>
          </form>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-neutral-100">
            <div>
              <h2 className="text-base font-bold text-neutral-950">
                Bitácora de Movimientos de Inventario ({filteredInventoryMovements.length})
              </h2>
              <p className="text-xs text-neutral-500">
                Registro automático de quién y cuándo realizó cada entrada, venta, ajuste o
                recuperación de stock.
              </p>
            </div>

            <input
              type="text"
              value={movSearch}
              onChange={(e) => setMovSearch(e.target.value)}
              placeholder="Buscar producto, usuario o referencia..."
              className="w-full lg:w-72 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-950 focus:border-neutral-950 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'Todos',
              'Entrada de producto',
              'Salida por venta',
              'Venta por conteo de cierre',
              'Ajuste por modificación',
              'Recuperación de stock',
            ].map((tipo) => (
              <button
                key={tipo}
                type="button"
                onClick={() => setMovFilter(tipo)}
                style={movFilter === tipo ? theme.buttonStyle : undefined}
                className={`rounded-xl border px-3.5 py-1.5 text-sm font-semibold transition cursor-pointer ${
                  movFilter === tipo
                    ? 'border-transparent'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-400'
                }`}
              >
                {tipo}
              </button>
            ))}
          </div>

          {filteredInventoryMovements.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-8 text-center text-sm text-neutral-500">
              No hay movimientos de inventario registrados para este filtro.
            </div>
          ) : (
            <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden">
              {filteredInventoryMovements.map((m) => {
                const isPositive = Number(m.cantidad) > 0;
                const isEntryOrRecovery =
                  m.tipo === 'Entrada de producto' || m.tipo === 'Recuperación de stock';
                const prodMatch = products.find((p) => p.id === m.productId);
                return (
                  <div
                    key={m.id}
                    className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <ProductCategoryBadge
                        category={prodMatch?.categoria || ''}
                        customImage={prodMatch?.imagenUrl || ''}
                        productName={m.productoNombre}
                        className="h-10 w-10 rounded-xl shrink-0"
                        iconClassName="h-7 w-7"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              isEntryOrRecovery
                                ? 'border-neutral-950 bg-neutral-950 text-white'
                                : 'border-neutral-300 bg-neutral-100 text-neutral-900'
                            }`}
                          >
                            {m.tipo}
                          </span>
                          <span className="text-base font-bold text-neutral-950 truncate">
                            {m.productoNombre}
                          </span>
                          {m.referenciaId && (
                            <span className="font-mono text-xs text-neutral-500">
                              {m.referenciaId}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-neutral-600">
                          {m.detalle} · Por <strong className="text-neutral-900">{m.usuario}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                      <div className="font-mono text-base font-extrabold text-neutral-950">
                        {isPositive ? `+${m.cantidad}` : m.cantidad}{' '}
                        <span className="text-xs font-normal text-neutral-500">
                          ({m.stockAnterior} → {m.stockNuevo})
                        </span>
                      </div>
                      <div className="font-mono text-xs text-neutral-500">
                        {m.fecha} · {m.hora}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 space-y-3">
          {cartDetails.length > 0 && (
            <div className="lg:hidden rounded-xl border border-zinc-200 bg-slate-50 text-zinc-900 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#E10600]">
                  Ticket activo ({cartDetails.reduce((s, d) => s + d.qty, 0)} art.)
                </div>
                <div className="font-mono text-sm font-black text-zinc-900">{formatMXN(cartTotal)}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof document !== 'undefined') {
                    document.getElementById('pos-active-ticket')?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="min-h-[40px] rounded-xl bg-[#E10600] px-3.5 py-2 text-xs font-black text-white shrink-0 cursor-pointer"
              >
                Ir al ticket ↓
              </button>
            </div>
          )}

          {posFeedback && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
              <span>{posFeedback}</span>
              {lastReceipt && (
                <button
                  type="button"
                  onClick={() => handlePrintTicket(lastReceipt)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
                >
                  <Printer className="h-3 w-3" /> Imprimir ticket
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1">
              <Barcode className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={posScanInputRef}
                type="text"
                value={posScanQuery}
                onChange={(e) => setPosScanQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handlePosBarcodeSubmit(posScanQuery);
                  }
                }}
                placeholder="Escanea código de barras / SKU + Enter, o busca producto..."
                aria-label="Escáner de código de barras o buscador de productos"
                className="w-full rounded-xl border border-zinc-300 bg-white pl-9 pr-16 py-2.5 text-xs font-semibold text-zinc-900 placeholder-zinc-400 focus:border-[#E10600] focus:outline-none"
              />
              {posScanQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPosScanQuery('');
                    posScanInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-zinc-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700 hover:bg-zinc-200 cursor-pointer"
                >
                  Limpiar
                </button>
              )}
            </div>
            {isAdmin && hideSubTabs && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditCatalogMode((prev) => !prev);
                    setConfirmDeleteProdId(null);
                  }}
                  className={`whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer shrink-0 ${
                    editCatalogMode
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{editCatalogMode ? 'Listo' : 'Editar catálogo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setShowProductModal(true);
                  }}
                  className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-xs font-bold text-zinc-900 hover:border-zinc-950 transition cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5 text-[#E10600]" />
                  <span>Nuevo Producto</span>
                </button>
              </div>
            )}
            {scanFlashMsg && (
              <div
                role="status"
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-800 shrink-0"
              >
                {scanFlashMsg}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {visibleCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  category === cat.id
                    ? 'border-[#E10600] bg-[#E10600] text-white'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 hover:text-zinc-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((p) => {
              const isLow = p.stock <= p.stockMinimo;
              const outOfStock = p.stock <= 0;

              return (
                <div
                  key={p.id}
                  className={`relative rounded-xl border bg-white shadow-xs transition ${
                    outOfStock
                      ? 'border-zinc-200 opacity-55'
                      : isLow
                      ? 'border-amber-400 hover:border-zinc-400'
                      : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {isAdmin && editCatalogMode && (
                    <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingProduct(p);
                          setShowProductModal(true);
                        }}
                        title="Editar producto o precio"
                        className="rounded-lg border border-zinc-300 bg-white/95 p-1.5 text-zinc-700 hover:border-zinc-950 hover:text-zinc-950 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {onDeleteProduct && (
                        <button
                          type="button"
                          disabled={deletingProdId === p.id}
                          onClick={async (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (confirmDeleteProdId !== p.id) {
                              setConfirmDeleteProdId(p.id);
                              setTimeout(() => {
                                setConfirmDeleteProdId((cur) => (cur === p.id ? null : cur));
                              }, 3500);
                              return;
                            }
                            setDeletingProdId(p.id);
                            try {
                              await onDeleteProduct(p);
                              setConfirmDeleteProdId(null);
                            } finally {
                              setDeletingProdId(null);
                            }
                          }}
                          title={
                            confirmDeleteProdId === p.id
                              ? 'Clic de nuevo para confirmar eliminación'
                              : 'Eliminar producto'
                          }
                          className={`rounded-lg border p-1.5 cursor-pointer transition ${
                            confirmDeleteProdId === p.id
                              ? 'border-[#E10600] bg-[#E10600] text-white px-2 text-[10px] font-black'
                              : 'border-zinc-300 bg-white/95 text-zinc-600 hover:border-[#E10600] hover:text-red-700'
                          }`}
                        >
                          {confirmDeleteProdId === p.id ? (
                            'Confirmar'
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      addToCart(p);
                    }}
                    className={`group w-full h-full p-2.5 flex flex-col justify-between gap-2 text-left rounded-xl ${
                      outOfStock ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <ProductCategoryBadge
                      category={p.categoria}
                      customImage={p.imagenUrl}
                      productName={p.nombre}
                      className="h-20 w-full rounded-lg bg-slate-100"
                      iconClassName="h-12 w-12"
                    />

                    <div className="space-y-1 w-full">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 truncate">
                        {getCategoryDisplayLabel(p.categoria, p.nombre)}
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 leading-snug line-clamp-2">
                        {p.nombre}
                      </h3>
                    </div>

                    <div className="w-full flex items-end justify-between pt-2.5 border-t border-zinc-200">
                      <div>
                        <div className="font-mono text-lg sm:text-xl font-black text-zinc-900">
                          {formatMXN(p.precioMXN)}
                        </div>
                        <div
                          className={`text-xs font-semibold ${
                            outOfStock
                              ? 'text-red-700 line-through'
                              : isLow
                              ? 'text-amber-700'
                              : 'text-zinc-600'
                          }`}
                        >
                          {outOfStock
                            ? 'Agotado'
                            : `${p.stock} ${p.unidad}(s)${isLow ? ' · Stock bajo' : ''}`}
                        </div>
                      </div>

                      <span className="inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-bold text-zinc-900 transition group-hover:border-[var(--brand-primary,#E10600)] group-hover:bg-[var(--brand-primary,#E10600)] group-hover:text-white">
                        <Plus className="h-3.5 w-3.5 mr-1" /> Agregar
                      </span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Fast Checkout Ticket linked to open shift */}
        <aside
          id="pos-active-ticket"
          className="lg:col-span-4 rounded-2xl border border-zinc-200 bg-slate-50 p-4 space-y-3.5 sticky top-20 text-zinc-900 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-zinc-200 pb-2.5">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#E10600]" />
              <div>
                <h2 className="text-sm font-black text-zinc-900">Ticket de Venta</h2>
                <div className="text-[11px] text-zinc-600">Turno {currentShift}</div>
              </div>
            </div>
            {cartDetails.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setCashReceivedInput('');
                }}
                className="whitespace-nowrap text-xs text-zinc-600 hover:text-zinc-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Vaciar
              </button>
            )}
          </div>

          {cartDetails.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              Toca un producto para agregarlo al ticket.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {cartDetails.map((item) => {
                if (item.isMembership) {
                  const hasManualOverride =
                    isAdmin &&
                    Number.isFinite(Number(item.catalogPlanPrice)) &&
                    Math.abs((Number(item.precioMXN) || 0) - Number(item.catalogPlanPrice)) >= 0.01;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                            {item.isNewMember ? 'Alta de Socio' : 'Renovación · Socio'}
                          </div>
                          <div className="text-sm font-black text-zinc-950 truncate">
                            {item.memberName || item.nombre}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          aria-label={`Eliminar ${item.nombre} del ticket`}
                          title="Quitar membresía del ticket"
                          className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-red-300 bg-red-50 p-1 text-red-700 hover:bg-[#E10600] hover:text-white transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Plan
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeMembershipPlans.map((plan) => {
                            const isSelected =
                              (item.matchedPlan?.id && plan.id && item.matchedPlan.id === plan.id) ||
                              String(item.planName || '').toLowerCase() === String(plan.name || '').toLowerCase();
                            return (
                              <button
                                key={plan.id || plan.name}
                                type="button"
                                onClick={() => updateCartMembershipPlan(item.id, plan)}
                                className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                                  isSelected
                                    ? 'border-[#E10600] bg-[#E10600] text-white shadow-2xs'
                                    : 'border-zinc-300 bg-slate-50 text-zinc-800 hover:border-zinc-950 hover:bg-white'
                                }`}
                              >
                                {plan.name} · {getPlanDisciplineLabel(plan.discipline, plan.name)}{' '}
                                {formatMXN(plan.price)} · {plan.duration_days}d
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-200 bg-slate-50/80 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-zinc-700">
                            {item.isNewMember ? 'Fecha de inicio:' : 'Fecha de inicio de renovación:'}
                          </label>
                          <input
                            type="date"
                            value={item.startDate || ''}
                            onChange={(e) => updateCartMembershipStartDate(item.id, e.target.value)}
                            className="rounded-lg border border-zinc-300 bg-white px-2 py-1 font-mono text-xs font-bold text-zinc-950 focus:border-[#E10600] focus:outline-none"
                          />
                        </div>

                        {item.hasFutureCurrentExpiry && item.startDate !== item.rawCurrentExpiry && (
                          <button
                            type="button"
                            onClick={() => updateCartMembershipStartDate(item.id, item.rawCurrentExpiry)}
                            className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-800 hover:border-zinc-950 hover:bg-zinc-50 transition cursor-pointer text-center"
                          >
                            Continuar desde su vencimiento actual ({item.rawCurrentExpiry})
                          </button>
                        )}

                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-200/80 text-[11px]">
                          <div>
                            <span className="text-zinc-500 block">Inicia</span>
                            <span className="font-mono font-bold text-zinc-900">{item.startDate}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-zinc-500 block">Nuevo vencimiento</span>
                            <span className="font-mono font-black text-emerald-700">
                              {item.estimatedExpiry}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-100">
                        <span className="text-[11px] font-semibold text-zinc-600">
                          {isAdmin ? 'Total a cobrar ($MXN):' : 'Total a cobrar:'}
                        </span>
                        {isAdmin ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-zinc-500">$</span>
                            <input
                              type="number"
                              min={1}
                              step="any"
                              aria-label={`Monto para ${item.memberName || item.nombre}`}
                              value={item.rawAmountInput}
                              onChange={(e) => updateCartMembershipPrice(item.id, e.target.value)}
                              className="w-24 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-right font-mono text-xs font-black text-zinc-950 focus:border-[#E10600] focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-slate-100 px-2.5 py-1 font-mono text-xs font-black text-zinc-900">
                            <Lock className="h-3 w-3 text-zinc-500" />
                            {formatMXN(item.precioMXN)}
                          </span>
                        )}
                      </div>

                      {hasManualOverride && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          <span>
                            Monto editado manualmente (Plan: {formatMXN(item.catalogPlanPrice)})
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-zinc-900 truncate">
                      {item.nombre}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-600">
                      <span>
                        {formatMXN(item.precioMXN)} × {item.qty} = {formatMXN(item.subtotal)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.id, -1, item.stock)}
                      aria-label={`Disminuir cantidad de ${item.nombre}`}
                      className="min-h-[36px] min-w-[32px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white p-1 text-zinc-700 hover:border-zinc-950 hover:text-zinc-950 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono text-xs font-bold w-5 text-center text-zinc-900">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.id, 1, item.stock)}
                      aria-label={`Aumentar cantidad de ${item.nombre}`}
                      className="min-h-[36px] min-w-[32px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white p-1 text-zinc-700 hover:border-zinc-950 hover:text-zinc-950 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      aria-label={`Eliminar ${item.nombre} del ticket`}
                      title="Quitar artículo del ticket"
                      className="ml-0.5 min-h-[36px] min-w-[32px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border border-red-300 bg-red-50 p-1 text-red-700 hover:bg-[#E10600] hover:text-white transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5 pt-2.5 border-t border-zinc-200">
            <div className="grid grid-cols-3 gap-1.5">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaymentMethod(pm)}
                  className={`whitespace-nowrap rounded-lg border py-1.5 text-xs font-bold transition cursor-pointer ${
                    paymentMethod === pm
                      ? 'border-zinc-950 bg-zinc-950 text-white'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:text-zinc-950'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>

            {paymentMethod === 'Efectivo' && cartTotal > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-white p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-zinc-700">Efectivo recibido:</span>
                  <input
                    type="number"
                    min={0}
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    placeholder={String(cartTotal)}
                    className="w-24 rounded-lg border border-zinc-300 bg-white px-2 py-1 text-right font-mono font-bold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                  />
                </div>
                {posChangeDue !== null && (
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-zinc-600">Cambio:</span>
                    <span
                      className={`font-mono ${
                        posChangeDue >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {posChangeDue >= 0
                        ? formatMXN(posChangeDue)
                        : `Faltan ${formatMXN(Math.abs(posChangeDue))}`}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-xs text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono font-semibold text-zinc-900">{formatMXN(cartTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-zinc-800">Total</span>
                <span className="font-mono text-2xl font-black text-zinc-900">
                  {formatMXN(cartTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={isSubmitting || cartDetails.length === 0 || !isCashOpen}
              onClick={handleCheckout}
              className="whitespace-nowrap w-full min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E10600] text-white py-2.5 text-sm font-black disabled:bg-zinc-200 disabled:text-zinc-500 hover:bg-red-700 transition cursor-pointer shadow-sm"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span>Procesando...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>
                    {!isCashOpen ? (
                      'Caja cerrada'
                    ) : (
                      <>
                        {cartDetails.length > 0 &&
                        cartDetails.every((d) => d.isMembership) &&
                        cartDetails.some((d) => !d.isNewMember)
                          ? cartTotal > 0
                            ? `Confirmar renovación (${formatMXN(cartTotal)})`
                            : 'Confirmar renovación'
                          : cartTotal > 0
                          ? `Confirmar Cobro (${formatMXN(cartTotal)})`
                          : 'Confirmar Cobro'}
                        <span className="hidden sm:inline opacity-75 ml-1">(F2)</span>
                      </>
                    )}
                  </span>
                </>
              )}
            </button>

            <label className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 cursor-pointer">
              <span>Auto-imprimir ticket al cobrar</span>
              <input
                type="checkbox"
                checked={autoPrintTicket}
                onChange={(e) => toggleAutoPrint(e.target.checked)}
                className="h-4 w-4 accent-[#E10600] cursor-pointer"
              />
            </label>

            <button
              type="button"
              disabled={cartDetails.length === 0 && !lastReceipt}
              onClick={() => handlePrintTicket()}
              className="whitespace-nowrap w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white py-2 text-xs font-bold text-zinc-800 hover:border-zinc-950 disabled:opacity-40 transition cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              {cartDetails.length > 0
                ? 'Imprimir Ticket'
                : lastReceipt
                ? `Imprimir Último Ticket (${formatMXN(lastReceipt.totalMXN)})`
                : 'Imprimir Ticket'}
            </button>
          </div>
        </aside>
      </div>
      )}

      {showProductModal && (
        <ProductFormModal
          product={editingProduct}
          products={activeProducts}
          gymId={gymConfig?.gym_id || 'default'}
          theme={theme}
          onClose={() => {
            setShowProductModal(false);
            setEditingProduct(null);
          }}
          onSaveProduct={async (saved) => {
            const res = await onSaveProduct?.(saved);
            if (res !== false && res?.ok !== false) {
              setShowProductModal(false);
              setEditingProduct(null);
            }
            return res;
          }}
          onDeleteProduct={
            onDeleteProduct
              ? async (prod) => {
                  const res = await onDeleteProduct(prod);
                  if (res !== false && res?.ok !== false) {
                    setShowProductModal(false);
                    setEditingProduct(null);
                  }
                  return res;
                }
              : undefined
          }
          onRestockAndPrice={async ({ product, addUnits, newPrice }) => {
            const res = await onSaveProduct?.({
              ...product,
              stock: (Number(product.stock) || 0) + addUnits,
              precioMXN: newPrice,
              _movementType: 'Entrada de producto',
              _addedUnits: addUnits,
            });
            if (res !== false && res?.ok !== false) {
              setShowProductModal(false);
              setEditingProduct(null);
            }
          }}
        />
      )}
    </div>
  );
}

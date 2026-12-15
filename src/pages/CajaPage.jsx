import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowUpDown,
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  Landmark,
  Loader2,
  Lock,
  MinusCircle,
  Printer,
  Scissors,
  ShoppingBag,
  Unlock,
  Wallet,
  X,
} from 'lucide-react';
import { PAYMENT_METHODS } from '../data/mockData';
import { computeCashSummary } from '../services/gymApi';
import { fetchGymTransactionsFromCloud } from '../services/syncEngine';
import { printThermalTicket } from '../services/thermalPrinterService';
import { exportCashRegisterToCSV } from '../utils/exportData';
import { addDaysISO, getMexicoDateString, toISODate } from '../utils/memberEnrich';
import { PNL_EXPENSE_CATEGORY_ITEMS, PNL_PAYMENT_METHODS } from '../utils/pnlUtils';
import { formatMXN } from '../utils/storage';
import ProductCategoryBadge, {
  resolveProductCategoryKey,
} from '../components/ProductCategoryBadge';
import RoleBadge, { normalizeRoleKey } from '../components/RoleBadge';
import ShiftAnimatedBadge from '../components/ShiftAnimatedBadge';
import CounterPOSPage from './CounterPOSPage';
import { resolveAutoShiftInfo } from '../utils/shiftUtils';

const CAJA_MENU_ITEMS = [
  { id: 'inventario', label: '1. Cobrar (Mostrador)', icon: ShoppingBag },
  { id: 'movimientos', label: '2. Movimientos y Gastos', icon: ArrowUpDown },
  { id: 'corte', label: '3. Corte del Turno', icon: Scissors },
];

export default function CajaPage({
  gymId = 'default',
  products = [],
  inventoryMovements = [],
  renewals = [],
  transactions = [],
  expenses = [],
  shiftHistory = [],
  gymConfig,
  posCart,
  onPosCartChange,
  theme,
  activeUser = null,
  currentShift = 'Matutino',
  cashShiftSession = null,
  isAdmin = true,
  canViewCharts = isAdmin,
  canDeleteHistory = isAdmin,
  initialCajaTab = 'inventario',
  onClearInitialCajaTab,
  initialPosTab = null,
  onClearInitialPosTab,
  onOpenCashShift,
  onCloseShiftCut,
  onUpdateClosedCut,
  onCancelPosSale,
  onSaveProduct,
  onDeleteProduct,
  onCompleteSale,
  onSubmitPhysicalCount,
  onRegisterPurchaseOrExpense,
  onRegisterQuickExpense,
  onGoToMembers,
}) {
  const todayISO = toISODate();
  const yesterdayISO = addDaysISO(todayISO, -1);
  const weekAgoISO = addDaysISO(todayISO, -6);
  const monthStartISO = `${todayISO.slice(0, 7)}-01`;

  const autoShiftInfo = resolveAutoShiftInfo({ cashShiftSession, currentShift });
  const resolvedShift = autoShiftInfo.detectedShift;
  const previousOpenShift = autoShiftInfo.previousOpenShift;
  const isCashOpen = cashShiftSession ? cashShiftSession.isOpen !== false : true;
  const fondoInicialMXN = Math.max(0, Number(cashShiftSession?.fondoInicialMXN) || 0);

  const isOwnerAdmin =
    Boolean(isAdmin) &&
    normalizeRoleKey(activeUser?.rol || (isAdmin ? 'Admin' : 'Recepcionista')) === 'Admin';
  const visibleCajaMenuItems = useMemo(
    () => CAJA_MENU_ITEMS.filter((item) => !item.adminOnly || isOwnerAdmin),
    [isOwnerAdmin]
  );

  const hasPendingMembershipInCart = useMemo(
    () =>
      Array.isArray(posCart) &&
      posCart.some((it) => Boolean(it?.isMembership || it?.type === 'membership' || it?.pendingMembership)),
    [posCart]
  );
  const hasPendingPosCharge = useMemo(
    () => hasPendingMembershipInCart || (Array.isArray(posCart) && posCart.length > 0),
    [hasPendingMembershipInCart, posCart]
  );

  const normalizedInitialCajaTab =
    initialCajaTab === 'mensualidades'
      ? 'movimientos'
      : initialPosTab === 'conteo'
      ? 'corte'
      : initialCajaTab;

  const [activeCajaTab, setActiveCajaTab] = useState(
    hasPendingMembershipInCart
      ? 'inventario'
      : visibleCajaMenuItems.some((t) => t.id === normalizedInitialCajaTab)
      ? normalizedInitialCajaTab
      : 'inventario'
  );
  const prioritizeCheckoutTop = Boolean(hasPendingPosCharge && activeCajaTab === 'inventario');
  const [actionError, setActionError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');

  // Closed register open-shift form
  const [openingFloatDraft, setOpeningFloatDraft] = useState(String(fondoInicialMXN || 500));
  const [isOpeningCash, setIsOpeningCash] = useState(false);
  const openCashLockRef = useRef(false);

  // Tab 1: Corte de Caja
  const [initialFloatOverrideInput, setInitialFloatOverrideInput] = useState(null);
  const [nextShiftFloatInput, setNextShiftFloatInput] = useState(null);
  const [physicalCashInput, setPhysicalCashInput] = useState('');
  const [waterCountInput, setWaterCountInput] = useState('');
  const [isClosingCut, setIsClosingCut] = useState(false);
  const closeCutLockRef = useRef(false);
  const [adminCloseWithoutCount, setAdminCloseWithoutCount] = useState(false);
  const [showTotalTurnoDetails, setShowTotalTurnoDetails] = useState(false);
  const [editingCutId, setEditingCutId] = useState(null);
  const [cutNetoDraft, setCutNetoDraft] = useState('');
  const [cutNoteDraft, setCutNoteDraft] = useState('');

  // Modal rápido 4 campos: - Registrar Gasto (Caja Chica -> Corte + P&L)
  const [quickExpOpen, setQuickExpOpen] = useState(false);
  const [quickExpConcept, setQuickExpConcept] = useState('');
  const [quickExpAmount, setQuickExpAmount] = useState('');
  const [quickExpCategory, setQuickExpCategory] = useState(PNL_EXPENSE_CATEGORY_ITEMS[0].id);
  const [quickExpPaymentMethod, setQuickExpPaymentMethod] = useState('efectivo_caja');
  const [isSavingQuickExp, setIsSavingQuickExp] = useState(false);
  const [quickExpError, setQuickExpError] = useState('');

  useEffect(() => {
    if (initialCajaTab || initialPosTab === 'conteo') {
      const targetTab =
        initialPosTab === 'conteo'
          ? 'corte'
          : initialCajaTab === 'mensualidades'
          ? 'movimientos'
          : initialCajaTab;
      setActiveCajaTab(
        visibleCajaMenuItems.some((t) => t.id === targetTab) ? targetTab : 'inventario'
      );
      onClearInitialCajaTab?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCajaTab, initialPosTab, isOwnerAdmin]);

  useEffect(() => {
    if (hasPendingMembershipInCart) {
      setActiveCajaTab('inventario');
    }
  }, [hasPendingMembershipInCart]);

  useEffect(() => {
    if (!visibleCajaMenuItems.some((t) => t.id === activeCajaTab)) {
      setActiveCajaTab('inventario');
    }
  }, [visibleCajaMenuItems, activeCajaTab]);

  // Tab 3: Compras / Egresos
  const [purchaseMode, setPurchaseMode] = useState('surtido'); // 'surtido' | 'gasto'
  const [purchaseProductId, setPurchaseProductId] = useState(products[0]?.id || '');
  const [purchaseQty, setPurchaseQty] = useState(10);
  const [purchaseUnitCost, setPurchaseUnitCost] = useState(25);
  const [purchaseConcept, setPurchaseConcept] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [purchaseMethod, setPurchaseMethod] = useState('Efectivo');
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);

  // Tab 5: Movimientos (by Date)
  const [movDateFilter, setMovDateFilter] = useState(todayISO); // 'all' | YYYY-MM-DD
  const [movTypeFilter, setMovTypeFilter] = useState('todos'); // 'todos' | 'entradas' | 'salidas'
  const [confirmVoidId, setConfirmVoidId] = useState(null);

  // Tab 7: Total Mensualidades (Día / Rango)
  const [memDateStart, setMemDateStart] = useState(todayISO);
  const [memDateEnd, setMemDateEnd] = useState(todayISO);

  const isWorkerOnly = !canViewCharts && !isAdmin;
  const visibleTransactions = useMemo(
    () =>
      isWorkerOnly
        ? (transactions || []).filter((t) => (t.turno || resolvedShift) === resolvedShift)
        : transactions || [],
    [transactions, isWorkerOnly, resolvedShift]
  );
  const visibleExpenses = useMemo(
    () =>
      isWorkerOnly
        ? (expenses || []).filter((e) => (e.turno || resolvedShift) === resolvedShift)
        : expenses || [],
    [expenses, isWorkerOnly, resolvedShift]
  );

  const cashSummary = useMemo(
    () => computeCashSummary(visibleTransactions, visibleExpenses),
    [visibleTransactions, visibleExpenses]
  );

  const cashExpensesEfectivo = useMemo(
    () =>
      visibleExpenses
        .filter((e) =>
          e.payment_method
            ? e.payment_method === 'efectivo_caja'
            : (e.metodo || 'Efectivo') === 'Efectivo'
        )
        .reduce((sum, e) => sum + (Number(e.montoMXN) || 0), 0),
    [visibleExpenses]
  );

  const activeProducts = useMemo(
    () => (products || []).filter((p) => p && p.is_active !== false && p.activo !== false),
    [products]
  );

  const effectiveFondoInicialMXN =
    initialFloatOverrideInput === null
      ? fondoInicialMXN
      : Math.max(0, Number(initialFloatOverrideInput) || 0);
  const efectivoIngresosTotal = cashSummary.byMethod?.Efectivo || 0;
  const expectedCashInDrawer = Math.max(
    0,
    effectiveFondoInicialMXN + efectivoIngresosTotal - cashExpensesEfectivo
  );
  const countedCashNum =
    physicalCashInput === '' ? null : Math.max(0, Number(physicalCashInput) || 0);
  const cashDifference =
    countedCashNum === null ? null : countedCashNum - expectedCashInDrawer;
  const effectiveNextShiftFloatMXN =
    nextShiftFloatInput === null
      ? effectiveFondoInicialMXN
      : Math.max(0, Number(nextShiftFloatInput) || 0);
  const baseDrawerForWithdrawal =
    countedCashNum !== null ? countedCashNum : expectedCashInDrawer;
  const cashToWithdrawMXN = Math.max(0, baseDrawerForWithdrawal - effectiveNextShiftFloatMXN);

  const waterProducts = useMemo(() => {
    const literalWaters = activeProducts.filter(
      (p) => resolveProductCategoryKey(p.categoria, p.nombre) === 'agua'
    );
    if (literalWaters.length > 0) return literalWaters;
    return activeProducts.filter((p) => p.categoria === 'Bebidas');
  }, [activeProducts]);
  const expectedWaterStock = useMemo(
    () => waterProducts.reduce((sum, p) => sum + (Number(p.stock) || 0), 0),
    [waterProducts]
  );
  const waterUnitRefPrice = useMemo(
    () => (waterProducts.length > 0 ? Number(waterProducts[0].precioMXN) || 0 : 0),
    [waterProducts]
  );
  const countedWaterNum =
    waterCountInput === '' ? null : Math.max(0, Math.round(Number(waterCountInput) || 0));
  const waterDifference =
    countedWaterNum === null ? null : countedWaterNum - expectedWaterStock;

  const showTempMessage = (msg, isErr = false) => {
    if (isErr) {
      setActionError(msg);
      setActionFeedback('');
    } else {
      setActionFeedback(msg);
      setActionError('');
    }
  };

  const lowStockProducts = useMemo(
    () =>
      activeProducts.filter(
        (p) => Number(p.stock || 0) <= Math.max(2, Number(p.stockMinimo ?? 5))
      ),
    [activeProducts]
  );

  const handleQuickExpenseSubmit = async (e) => {
    e.preventDefault();
    if (isSavingQuickExp) return;
    if (!isCashOpen) {
      setQuickExpError('La caja está cerrada. Abre un turno primero para registrar un gasto.');
      return;
    }
    const cleanConcept = quickExpConcept.trim();
    const numericAmount = Number(quickExpAmount);
    if (!cleanConcept) {
      setQuickExpError('Ingresa el concepto del gasto.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setQuickExpError('Ingresa un monto válido mayor a $0 MXN.');
      return;
    }
    setIsSavingQuickExp(true);
    setQuickExpError('');
    try {
      const payload = {
        gym_id: gymId,
        concept: cleanConcept,
        concepto: cleanConcept,
        amount: Math.round(numericAmount * 100) / 100,
        montoMXN: Math.round(numericAmount * 100) / 100,
        category: quickExpCategory,
        payment_method: quickExpPaymentMethod,
        metodo: quickExpPaymentMethod === 'transferencia' ? 'Transferencia' : 'Efectivo',
        expense_date: todayISO,
        shift: resolvedShift,
        operator_name: activeUser?.nombre || 'Recepción',
      };
      if (onRegisterQuickExpense) {
        const res = await onRegisterQuickExpense(payload);
        if (res?.ok === false) {
          setQuickExpError(res.message || 'No se pudo guardar el gasto.');
          return;
        }
      } else {
        await onRegisterPurchaseOrExpense?.(payload);
      }
      setQuickExpOpen(false);
      setQuickExpConcept('');
      setQuickExpAmount('');
      setQuickExpPaymentMethod('efectivo_caja');
      showTempMessage(
        `Gasto registrado (${quickExpPaymentMethod === 'transferencia' ? 'Transferencia' : 'Efectivo de Caja'}): -${formatMXN(
          numericAmount
        )}`
      );
    } catch (err) {
      setQuickExpError(err?.message || 'Error al registrar el gasto.');
    } finally {
      setIsSavingQuickExp(false);
    }
  };

  const handlePurchaseSubmit = async (e) => {
    e.preventDefault();
    if (isSavingPurchase) return;
    if (!isCashOpen) {
      showTempMessage('La caja está cerrada. Abre turno para registrar compras o gastos.', true);
      return;
    }
    setIsSavingPurchase(true);
    try {
      if (purchaseMode === 'surtido') {
        if (!purchaseProductId) {
          throw new Error('Selecciona un producto para surtir.');
        }
        const qty = Math.max(1, Math.round(Number(purchaseQty) || 0));
        const unitCost = Math.max(0, Number(purchaseUnitCost) || 0);
        if (unitCost <= 0) {
          throw new Error('Ingresa el costo unitario mayor a $0.');
        }
        await onRegisterPurchaseOrExpense?.({
          productId: purchaseProductId,
          concepto: purchaseConcept.trim(),
          cantidad: qty,
          costoUnitarioMXN: unitCost,
          montoMXN: Math.round(qty * unitCost * 100) / 100,
          metodo: purchaseMethod,
        });
        showTempMessage(`Compra registrada (+${qty} stock · -${formatMXN(qty * unitCost)}).`);
        setPurchaseConcept('');
      } else {
        const cleanConcept = purchaseConcept.trim();
        const amt = Number(purchaseAmount) || 0;
        if (!cleanConcept) {
          throw new Error('Describe el concepto del gasto.');
        }
        if (amt <= 0) {
          throw new Error('Ingresa un monto mayor a $0.');
        }
        await onRegisterPurchaseOrExpense?.({
          concepto: cleanConcept,
          montoMXN: amt,
          metodo: purchaseMethod,
        });
        showTempMessage(`Egreso registrado: -${formatMXN(amt)}.`);
        setPurchaseConcept('');
        setPurchaseAmount('');
      }
    } catch (err) {
      showTempMessage(err?.message || 'No se pudo registrar la compra o egreso.', true);
    } finally {
      setIsSavingPurchase(false);
    }
  };

  const hasClosingCounts =
    String(physicalCashInput).trim() !== '' &&
    Number.isFinite(Number(physicalCashInput)) &&
    Number(physicalCashInput) >= 0 &&
    String(waterCountInput).trim() !== '' &&
    Number.isFinite(Number(waterCountInput)) &&
    Number(waterCountInput) >= 0;
  const canCloseWithoutCount = Boolean(isAdmin && adminCloseWithoutCount);

  const handleCloseCutAction = async () => {
    if (
      closeCutLockRef.current ||
      isClosingCut ||
      !isCashOpen ||
      (visibleTransactions.length === 0 && visibleExpenses.length === 0)
    ) {
      return;
    }
    if (!hasClosingCounts && !canCloseWithoutCount) {
      showTempMessage(
        'Conteo obligatorio: ingresa el efectivo contado en caja y el inventario físico de aguas antes de cerrar turno.',
        true
      );
      return;
    }
    closeCutLockRef.current = true;
    setIsClosingCut(true);
    try {
      const closedWithoutCount = Boolean(canCloseWithoutCount && !hasClosingCounts);
      const ok = await onCloseShiftCut?.({
        closedWithoutCount: Boolean(canCloseWithoutCount),
        cashCounted: String(physicalCashInput).trim() === '' ? null : countedCashNum,
        waterCounted: String(waterCountInput).trim() === '' ? null : countedWaterNum,
        initialFloatOverride:
          initialFloatOverrideInput === null ? null : effectiveFondoInicialMXN,
        nextShiftFloat:
          nextShiftFloatInput === null ? effectiveFondoInicialMXN : effectiveNextShiftFloatMXN,
      });
      if (ok === false) {
        showTempMessage('No se pudo cerrar el turno. Verifica los conteos finales.', true);
        return;
      }
      setPhysicalCashInput('');
      setWaterCountInput('');
      setInitialFloatOverrideInput(null);
      setNextShiftFloatInput(null);
      setAdminCloseWithoutCount(false);
      showTempMessage(
        closedWithoutCount || canCloseWithoutCount
          ? 'Cierre realizado por Admin sin conteo final.'
          : 'Corte de caja cerrado y guardado en historial.'
      );
    } catch (err) {
      showTempMessage(err?.message || 'Error al cerrar corte de caja.', true);
    } finally {
      closeCutLockRef.current = false;
      setIsClosingCut(false);
    }
  };

  // Live Active Shift Movements (for Total Turno expandable panel)
  const activeShiftMovements = useMemo(() => {
    const entries = (visibleTransactions || []).map((t) => ({
      id: t.id,
      fecha: t.fecha || todayISO,
      hora: t.hora || '—',
      kind: 'entrada',
      origen: t.origen || 'Membresía',
      concepto: t.concepto,
      metodo: t.metodo || 'Efectivo',
      operador: t.trabajadorNombre || activeUser?.nombre || 'Recepción',
      operadorRol: t.trabajadorRol || 'Recepcionista',
      montoMXN: Number(t.montoMXN) || 0,
      anulada: Boolean(t.anulada),
    }));
    const outflows = (visibleExpenses || []).map((e) => ({
      id: e.id,
      fecha: e.fecha || todayISO,
      hora: e.hora || '—',
      kind: 'salida',
      origen: e.tipo === 'compra' ? 'Compra / Surtido' : 'Gasto',
      concepto: e.concepto,
      metodo: e.metodo || 'Efectivo',
      operador: e.trabajadorNombre || activeUser?.nombre || 'Recepción',
      operadorRol: e.trabajadorRol || 'Recepcionista',
      montoMXN: Number(e.montoMXN) || 0,
      anulada: false,
    }));
    return [...entries, ...outflows];
  }, [visibleTransactions, visibleExpenses, todayISO, activeUser?.nombre]);

  // Unified Movements (Inflows from visibleTransactions + historical cuts + Outflows from visibleExpenses)
  const combinedMovements = useMemo(() => {
    const entries = (visibleTransactions || []).map((t) => ({
      id: t.id,
      fecha: t.fecha || todayISO,
      hora: t.hora || '—',
      kind: 'entrada',
      origen: t.origen || 'Membresía',
      concepto: t.concepto,
      metodo: t.metodo || 'Efectivo',
      operador: t.trabajadorNombre || 'Recepción',
      operadorRol: t.trabajadorRol || 'Recepcionista',
      montoMXN: Number(t.montoMXN) || 0,
      anulada: Boolean(t.anulada),
      raw: t,
    }));

    const outflows = (visibleExpenses || []).map((e) => ({
      id: e.id,
      fecha: e.fecha || todayISO,
      hora: e.hora || '—',
      kind: 'salida',
      origen: e.tipo === 'compra' ? 'Compra / Surtido' : 'Gasto',
      concepto: e.concepto,
      metodo: e.metodo || 'Efectivo',
      operador: e.trabajadorNombre || 'Recepción',
      operadorRol: e.trabajadorRol || 'Recepcionista',
      montoMXN: Number(e.montoMXN) || 0,
      anulada: false,
      raw: e,
    }));

    // Also include historical cut detalles when viewing earlier dates
    const seenIds = new Set([...entries, ...outflows].map((x) => x.id));
    const historicalRows = [];
    if (movDateFilter !== todayISO) {
      (shiftHistory || []).forEach((cut) => {
        const cutDateMatch = String(cut.fecha || '').match(/\d{4}-\d{2}-\d{2}/);
        const cutDate = cutDateMatch ? cutDateMatch[0] : todayISO;
        (cut.detalles || []).forEach((d) => {
          if (seenIds.has(d.id)) return;
          seenIds.add(d.id);
          historicalRows.push({
            id: d.id,
            fecha: cutDate,
            hora: d.hora || '—',
            kind: d.tipo === 'gasto' ? 'salida' : 'entrada',
            origen: d.origen || 'Corte anterior',
            concepto: d.concepto,
            metodo: d.metodo || 'Efectivo',
            operador: d.trabajadorNombre || cut.trabajadorNombre || 'Recepción',
            operadorRol: d.trabajadorRol || cut.trabajadorRol || 'Recepcionista',
            montoMXN: Number(d.montoMXN) || 0,
            anulada: false,
            raw: d,
          });
        });
      });
    }

    return [...entries, ...outflows, ...historicalRows].filter((m) => {
      if (movDateFilter !== 'all' && m.fecha !== movDateFilter) return false;
      if (movTypeFilter === 'entradas' && m.kind !== 'entrada') return false;
      if (movTypeFilter === 'salidas' && m.kind !== 'salida') return false;
      return true;
    });
  }, [visibleTransactions, visibleExpenses, shiftHistory, movDateFilter, movTypeFilter, todayISO]);

  const movementTotals = useMemo(() => {
    let inflows = 0;
    let outflows = 0;
    combinedMovements.forEach((m) => {
      if (m.anulada) return;
      if (m.kind === 'entrada') inflows += m.montoMXN;
      else outflows += m.montoMXN;
    });
    return { inflows, outflows, net: inflows - outflows };
  }, [combinedMovements]);

  // Membership Payments ("Total Mensualidades" by Day / Date Range)
  const membershipEntries = useMemo(() => {
    const byKey = new Map();
    const addEntry = (item) => {
      const key = `${item.fecha}|${item.memberNombre}|${item.montoMXN}|${item.id}`;
      if (!byKey.has(key)) byKey.set(key, item);
    };

    (visibleTransactions || [])
      .filter((t) => !t.anulada && t.origen !== 'Mostrador')
      .forEach((t) => {
        addEntry({
          id: t.id,
          fecha: t.fecha || todayISO,
          hora: t.hora || '—',
          memberNombre: String(t.concepto || '').replace(/^[^—]+—\s*/, '') || t.concepto,
          concepto: t.concepto,
          metodo: t.metodo || 'Efectivo',
          operador: t.trabajadorNombre || 'Recepción',
          montoMXN: Number(t.montoMXN) || 0,
        });
      });

    (renewals || []).forEach((r) => {
      addEntry({
        id: r.id,
        fecha: r.fecha || todayISO,
        hora: '—',
        memberNombre: r.memberNombre || 'Socio',
        concepto: `${r.tipo || 'Mensualidad'} — ${r.memberNombre || 'Socio'}`,
        metodo: r.metodo || 'Efectivo',
        operador: r.turno || resolvedShift,
        montoMXN: Number(r.montoMXN) || 0,
      });
    });

    (shiftHistory || []).forEach((cut) => {
      const cutDateMatch = String(cut.fecha || '').match(/\d{4}-\d{2}-\d{2}/);
      const cutDate = cutDateMatch ? cutDateMatch[0] : todayISO;
      (cut.detalles || []).forEach((d) => {
        if (d.tipo !== 'gasto' && d.origen !== 'Mostrador') {
          addEntry({
            id: d.id,
            fecha: cutDate,
            hora: d.hora || '—',
            memberNombre: String(d.concepto || '').replace(/^[^—]+—\s*/, '') || d.concepto,
            concepto: d.concepto,
            metodo: d.metodo || 'Efectivo',
            operador: d.trabajadorNombre || cut.trabajadorNombre || 'Recepción',
            montoMXN: Number(d.montoMXN) || 0,
          });
        }
      });
    });

    // Deduplicate same date+concept+amount across transactions and renewals
    const dedup = [];
    const seenSig = new Set();
    Array.from(byKey.values()).forEach((row) => {
      const sig = `${row.fecha}|${row.memberNombre}|${row.montoMXN}`;
      if (seenSig.has(sig)) return;
      seenSig.add(sig);
      dedup.push(row);
    });
    return dedup;
  }, [visibleTransactions, renewals, shiftHistory, resolvedShift, todayISO]);

  const membershipsTodayTotal = useMemo(
    () =>
      membershipEntries
        .filter((e) => e.fecha === todayISO)
        .reduce((s, e) => s + e.montoMXN, 0),
    [membershipEntries, todayISO]
  );

  const filteredMembershipEntries = useMemo(() => {
    const start = memDateStart || '0000-00-00';
    const end = memDateEnd || '9999-12-31';
    return membershipEntries.filter((e) => e.fecha >= start && e.fecha <= end);
  }, [membershipEntries, memDateStart, memDateEnd]);

  const filteredMembershipTotal = useMemo(
    () => filteredMembershipEntries.reduce((s, e) => s + e.montoMXN, 0),
    [filteredMembershipEntries]
  );

  // Corte del Día (Efectivo vs. Transferencia) desde public.gym_transactions + caja local (solo Dueño / Admin)
  const mexicoTodayISO = useMemo(() => getMexicoDateString(), []);
  const [cloudTodayTransactions, setCloudTodayTransactions] = useState([]);

  useEffect(() => {
    if (!isOwnerAdmin) return undefined;
    let active = true;
    const loadCloudTx = () => {
      fetchGymTransactionsFromCloud(gymId).then((res) => {
        if (active && res?.ok && Array.isArray(res.transactions)) {
          setCloudTodayTransactions(res.transactions);
        }
      });
    };
    loadCloudTx();
    const timer = setInterval(loadCloudTx, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [gymId, isOwnerAdmin, transactions]);

  const dailyCutSummary = useMemo(() => {
    const byId = new Map();
    const todayRows = [];
    (cloudTodayTransactions || []).forEach((tx) => {
      if (!tx?.id) return;
      const dateStr = tx.created_at ? getMexicoDateString(tx.created_at) : mexicoTodayISO;
      if (dateStr !== mexicoTodayISO) return;
      byId.set(String(tx.id), {
        id: String(tx.id),
        type: String(tx.type || 'membership'),
        concept: tx.concept || 'Cobro',
        amount: Number(tx.amount) || 0,
        payment_method: tx.payment_method || 'Efectivo',
        collected_by_name: tx.collected_by_name || '',
        collected_by_role: tx.collected_by_role || '',
      });
    });
    (visibleTransactions || []).forEach((t) => {
      if (!t?.id || t.anulada) return;
      const dateStr = t.fecha || (t.updated_at ? getMexicoDateString(t.updated_at) : mexicoTodayISO);
      if (dateStr !== mexicoTodayISO) return;
      const key = String(t.id);
      if (!byId.has(key)) {
        byId.set(key, {
          id: key,
          type: t.origen === 'Mostrador' ? 'pos' : 'membership',
          concept: t.concepto || 'Cobro',
          amount: Number(t.montoMXN) || 0,
          payment_method: t.metodo || 'Efectivo',
          collected_by_name: t.trabajadorNombre || activeUser?.nombre || '',
          collected_by_role: t.trabajadorRol || activeUser?.rol || '',
        });
      }
    });
    byId.forEach((v) => todayRows.push(v));

    let cashTotal = 0;
    let transferTotal = 0;
    let cardTotal = 0;
    let membershipTotal = 0;
    let posTotal = 0;
    todayRows.forEach((r) => {
      const m = String(r.payment_method || '').toLowerCase();
      if (m.includes('transfer')) transferTotal += r.amount;
      else if (m.includes('tarj') || m.includes('card')) cardTotal += r.amount;
      else cashTotal += r.amount;
      if (r.type === 'pos') posTotal += r.amount;
      else membershipTotal += r.amount;
    });

    const cashExpensesToday = (visibleExpenses || [])
      .filter((e) => {
        const d = e.fecha || (e.created_at ? getMexicoDateString(e.created_at) : mexicoTodayISO);
        return (
          d === mexicoTodayISO &&
          (e.payment_method ? e.payment_method === 'efectivo_caja' : (e.metodo || 'Efectivo') === 'Efectivo')
        );
      })
      .reduce((s, e) => s + (Number(e.montoMXN) || 0), 0);

    return {
      total: cashTotal + transferTotal + cardTotal,
      cashTotal,
      cashNetDrawer: Math.max(0, cashTotal - cashExpensesToday),
      cashExpensesToday,
      transferTotal,
      cardTotal,
      membershipTotal,
      posTotal,
      count: todayRows.length,
      recentCollectors: todayRows.slice(0, 4),
    };
  }, [cloudTodayTransactions, visibleTransactions, visibleExpenses, mexicoTodayISO, activeUser?.nombre, activeUser?.rol]);

  const financialOverviewSection = (
    <>
      {/* 0. Resumen Ejecutivo Corte del Día (Efectivo vs. Transferencia — Solo Admin) */}
      {isOwnerAdmin && (
        <section className="w-full rounded-2xl border border-[#27272A] bg-[#111114] p-3.5 sm:p-4 shadow-xs space-y-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-[#E10600]">
                Resumen Global Admin · {mexicoTodayISO}
              </div>
              <h2 className="text-sm sm:text-base font-black text-white">
                Corte del Día · Efectivo vs. Transferencia
              </h2>
            </div>
            <span className="rounded-full border border-[#27272A] bg-[#09090B] px-3 py-1 font-mono text-xs font-extrabold text-zinc-200">
              {dailyCutSummary.count} cobro{dailyCutSummary.count === 1 ? '' : 's'} hoy · Total {formatMXN(dailyCutSummary.total)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-emerald-500/35 bg-[#09090B] p-3">
              <div className="text-[10px] font-extrabold uppercase text-emerald-400">Efectivo Hoy</div>
              <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                {formatMXN(dailyCutSummary.cashTotal)}
              </div>
              <div className="text-[10px] text-emerald-400 font-mono">
                Neto caja: {formatMXN(dailyCutSummary.cashNetDrawer)}
              </div>
            </div>
            <div className="rounded-xl border border-sky-500/35 bg-[#09090B] p-3">
              <div className="text-[10px] font-extrabold uppercase text-sky-400">Transferencia Hoy</div>
              <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                {formatMXN(dailyCutSummary.transferTotal)}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono">
                Banco / SPEI directo
              </div>
            </div>
            <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-3">
              <div className="text-[10px] font-extrabold uppercase text-zinc-400">Membresías</div>
              <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                {formatMXN(dailyCutSummary.membershipTotal)}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono">
                Tarjeta: {formatMXN(dailyCutSummary.cardTotal)}
              </div>
            </div>
            <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-3">
              <div className="text-[10px] font-extrabold uppercase text-zinc-400">POS / Tienda</div>
              <div className="font-mono text-lg sm:text-xl font-black text-white mt-0.5">
                {formatMXN(dailyCutSummary.posTotal)}
              </div>
              <div className="text-[10px] text-zinc-400 font-mono">
                Gastos efec.: -{formatMXN(dailyCutSummary.cashExpensesToday)}
              </div>
            </div>
          </div>

          {dailyCutSummary.recentCollectors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
              <span className="font-bold text-zinc-300">Últimos cobros:</span>
              {dailyCutSummary.recentCollectors.map((r) => (
                <span
                  key={`cut-rec-${r.id}`}
                  className="rounded-lg border border-[#27272A] bg-[#09090B] px-2 py-0.5 font-mono text-zinc-300"
                >
                  {r.concept.slice(0, 26)} ({formatMXN(r.amount)} · {r.payment_method}
                  {r.collected_by_name ? ` · ${r.collected_by_name}` : ''})
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 1. Resumen del Turno Activo (Total, Efectivo, Transferencia, Tarjeta) */}
      <section className="w-full rounded-2xl border border-[#27272A] bg-[#111114] p-3.5 sm:p-4 flex flex-col gap-3 shadow-xs text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isCashOpen
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                  : 'bg-red-500/15 text-red-300 border border-red-500/35'
              }`}
            >
              {isCashOpen ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {isCashOpen ? `Caja abierta · Turno ${resolvedShift}` : 'Caja cerrada'}
            </span>
            {activeUser?.nombre && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-zinc-300">
                <RoleBadge
                  nombre={activeUser.nombre}
                  rol={activeUser.rol}
                  className="text-white"
                />
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setQuickExpError('');
                setQuickExpOpen(true);
              }}
              className="w-auto whitespace-nowrap inline-flex items-center gap-1 rounded-lg border border-[#E10600]/60 bg-[#E10600]/15 px-2.5 py-1 text-[11px] font-extrabold text-red-200 hover:bg-[#E10600] hover:text-white transition cursor-pointer"
            >
              <MinusCircle className="h-3 w-3" />
              <span>- Registrar Gasto</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTotalTurnoDetails((v) => !v)}
              className="w-auto whitespace-nowrap inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-[#E10600] cursor-pointer"
            >
              <Eye className="h-3 w-3" />
              <span>Movimientos ({activeShiftMovements.length})</span>
              {showTotalTurnoDetails ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
            {canViewCharts && (
              <button
                type="button"
                onClick={() =>
                  exportCashRegisterToCSV({
                    transactions,
                    expenses,
                    shiftHistory,
                    cashSummary,
                  })
                }
                className="w-auto whitespace-nowrap rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-[#E10600] cursor-pointer"
              >
                Exportar CSV
              </button>
            )}
          </div>
        </div>

        {/* 4 Tarjetas KPI Altas y Proporcionadas */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* TOTAL — Protagonista con acento rojo #E10600 */}
          <div
            style={{ borderColor: 'var(--brand-primary, #E10600)' }}
            className="rounded-2xl border bg-gradient-to-br from-[#23090b] via-[#151215] to-[#121215] p-4 min-h-[112px] flex flex-col justify-between gap-2 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-red-200">
                Total Turno
              </span>
              <span
                style={{ backgroundColor: 'var(--brand-primary, #E10600)' }}
                className="h-8 w-8 rounded-xl text-white inline-flex items-center justify-center shrink-0 shadow-xs"
              >
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-black text-white tracking-tight leading-none">
              {formatMXN(cashSummary.netTotal)}
            </div>
          </div>

          {/* EFECTIVO */}
          <div className="rounded-2xl border border-zinc-800 bg-[#16161b] p-4 min-h-[112px] flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                Efectivo
              </span>
              <span className="h-8 w-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 inline-flex items-center justify-center shrink-0">
                <Banknote className="h-4 w-4" />
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-tight leading-none">
              {formatMXN(cashSummary.byMethod?.Efectivo || 0)}
            </div>
          </div>

          {/* TRANSFERENCIA */}
          <div className="rounded-2xl border border-zinc-800 bg-[#16161b] p-4 min-h-[112px] flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                Transferencia
              </span>
              <span className="h-8 w-8 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 inline-flex items-center justify-center shrink-0">
                <Landmark className="h-4 w-4" />
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-tight leading-none">
              {formatMXN(cashSummary.byMethod?.Transferencia || 0)}
            </div>
          </div>

          {/* TARJETA */}
          <div className="rounded-2xl border border-zinc-800 bg-[#16161b] p-4 min-h-[112px] flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                Tarjeta
              </span>
              <span className="h-8 w-8 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-400 inline-flex items-center justify-center shrink-0">
                <CreditCard className="h-4 w-4" />
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tracking-tight leading-none">
              {formatMXN(cashSummary.byMethod?.Tarjeta || 0)}
            </div>
          </div>
        </div>

        {showTotalTurnoDetails && (
          <div className="rounded-xl border border-[#27272A] bg-[#09090B] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-200">
                Detalle de Movimientos del Turno Activo ({activeShiftMovements.length})
              </h3>
              <span className="text-[11px] text-zinc-400">
                Actualización en tiempo real
              </span>
            </div>
            {activeShiftMovements.length === 0 ? (
              <p className="text-xs text-zinc-500 py-3 text-center">
                Sin movimientos registrados en el turno activo todavía.
              </p>
            ) : (
              <>
                {/* Tarjetas móviles para movimientos del turno */}
                <div className="sm:hidden space-y-2.5 max-h-64 overflow-y-auto">
                  {activeShiftMovements.map((mov) => (
                    <div
                      key={`live-mob-${mov.id}`}
                      className={`rounded-xl border border-[#27272A] bg-[#111114] p-3.5 space-y-1.5 ${
                        mov.anulada ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={mov.anulada ? 'line-through text-xs text-zinc-500' : 'text-xs font-bold text-white'}>
                            {mov.concepto}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {mov.hora} · {mov.origen} · {mov.metodo}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-extrabold whitespace-nowrap ${
                            mov.anulada
                              ? 'line-through text-zinc-500'
                              : mov.kind === 'entrada'
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }`}
                        >
                          {mov.kind === 'entrada' ? '+' : '-'}
                          {formatMXN(mov.montoMXN)}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-300">
                        <RoleBadge nombre={mov.operador} rol={mov.operadorRol} showRoleText={false} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tabla escritorio */}
                <div className="hidden sm:block w-full overflow-x-auto rounded-lg border border-[#27272A] bg-[#111114] max-h-56 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#27272A] bg-[#09090B] text-[10px] font-bold uppercase text-zinc-400">
                        <th className="py-1.5 px-2.5">Hora</th>
                        <th className="py-1.5 px-2.5">Concepto</th>
                        <th className="py-1.5 px-2.5">Método</th>
                        <th className="py-1.5 px-2.5">Operador</th>
                        <th className="py-1.5 px-2.5 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#27272A]">
                      {activeShiftMovements.map((mov) => (
                        <tr key={`live-${mov.id}`} className={mov.anulada ? 'opacity-50' : ''}>
                          <td className="py-1.5 px-2.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                            {mov.hora}
                          </td>
                          <td className="py-1.5 px-2.5">
                            <span className={mov.anulada ? 'line-through text-zinc-500' : 'font-semibold text-white'}>
                              {mov.concepto}
                            </span>
                            <span className="ml-1.5 text-[10px] text-zinc-400">· {mov.origen}</span>
                          </td>
                          <td className="py-1.5 px-2.5 text-zinc-300">{mov.metodo}</td>
                          <td className="py-1.5 px-2.5 text-zinc-300">
                            <RoleBadge nombre={mov.operador} rol={mov.operadorRol} showRoleText={false} />
                          </td>
                          <td
                            className={`py-1.5 px-2.5 text-right font-mono font-bold whitespace-nowrap ${
                              mov.anulada
                                ? 'line-through text-zinc-500'
                                : mov.kind === 'entrada'
                                ? 'text-emerald-400'
                                : 'text-red-400'
                            }`}
                          >
                            {mov.kind === 'entrada' ? '+' : '-'}
                            {formatMXN(mov.montoMXN)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </>
  );

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-3 text-white">
      {!prioritizeCheckoutTop && financialOverviewSection}

      {/* Closed Cash Blocker if Caja is Closed */}
      {!isCashOpen && (
        <section className="rounded-2xl border border-[#E10600]/50 bg-[#111114] p-4 sm:p-5 space-y-3 text-white">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-red-300 flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#E10600]" /> Caja Cerrada · Abre un turno para cobrar o registrar compras
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Puedes consultar historial, cortes anteriores, inventario y productos en modo solo lectura.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (openCashLockRef.current || isOpeningCash) return;
              openCashLockRef.current = true;
              setIsOpeningCash(true);
              try {
                await onOpenCashShift?.({
                  turno: resolvedShift,
                  fondoInicialMXN: Math.max(0, Number(openingFloatDraft) || 0),
                });
                showTempMessage(`Caja abierta en turno ${resolvedShift}.`);
              } catch (err) {
                showTempMessage(err?.message || 'Error al abrir caja.', true);
              } finally {
                setTimeout(() => {
                  openCashLockRef.current = false;
                  setIsOpeningCash(false);
                }, 250);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4">
              <ShiftAnimatedBadge
                shift={resolvedShift}
                labelPrefix="Turno automático"
                compact
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Fondo inicial ($ MXN)
              </label>
              <input
                type="number"
                min={0}
                value={openingFloatDraft}
                onChange={(e) => setOpeningFloatDraft(e.target.value)}
                className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-mono font-bold text-white"
              />
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                disabled={isOpeningCash}
                className="w-full whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] text-white px-4 py-2 text-sm font-black hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isOpeningCash ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>Procesando...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4" /> Abrir Caja (Nuevo Turno)
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-[#E10600]/50 bg-[#E10600]/15 px-4 py-2.5 text-xs font-semibold text-red-200 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-[#E10600]" />
          <span>{actionError}</span>
        </div>
      )}

      {actionFeedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* 2. Barra Única de 3 Pestañas Claras en Caja (sin doble barra de 8 subpestañas) */}
      <div className="space-y-2.5">
        <nav
          aria-label="Submenús de Caja"
          className="rounded-xl border border-[#27272A] bg-[#111114] px-2.5 py-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleCajaMenuItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeCajaTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveCajaTab(item.id);
                      setActionError('');
                      setActionFeedback('');
                    }}
                    className={`w-auto whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-black transition cursor-pointer ${
                      isActive
                        ? 'border-[#E10600] bg-[#E10600] text-white shadow-xs shadow-[#E10600]/30'
                        : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:border-zinc-500 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                    {item.id === 'inventario' && lowStockProducts.length > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono font-extrabold ${
                          isActive ? 'bg-white text-[#E10600]' : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {lowStockProducts.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setQuickExpError('');
                setQuickExpOpen(true);
              }}
              className="w-auto whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg border border-[#E10600]/50 bg-[#E10600]/15 px-3 py-1.5 text-xs font-extrabold text-red-200 hover:bg-[#E10600] hover:text-white transition cursor-pointer"
            >
              <MinusCircle className="h-3.5 w-3.5" />
              <span>- Registrar Gasto</span>
            </button>
          </div>
        </nav>

        <section className="rounded-2xl border border-[#27272A] bg-[#111114] p-3.5 sm:p-4 space-y-3 min-w-0 w-full text-white transition-all">
          {/* PANEL 3: CORTE DEL TURNO */}
          {activeCajaTab === 'corte' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272A] pb-4">
                <div>
                  <h1 className="text-lg font-black text-white">Corte del Turno</h1>
                  <p className="text-xs text-zinc-400">
                    Arqueo del turno activo ({resolvedShift}) · Fondo inicial {formatMXN(effectiveFondoInicialMXN)}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <ShiftAnimatedBadge
                    shift={resolvedShift}
                    previousOpenShift={previousOpenShift}
                    labelPrefix="Turno activo"
                    compact
                  />

                  <button
                    type="button"
                    onClick={() =>
                      printThermalTicket(
                        {
                          type: 'corte',
                          gymName: gymConfig?.nombreGym || 'BLACK HORSE',
                          turno: resolvedShift,
                          operador: activeUser?.nombre || 'Recepción',
                          corteSummary: {
                            fondoInicialMXN: effectiveFondoInicialMXN,
                            membresiasMXN: cashSummary.membershipsMXN,
                            mostradorMXN: cashSummary.counterMXN,
                            efectivoMXN: efectivoIngresosTotal,
                            efectivoMembresiasMXN: cashSummary.efectivoMembershipsMXN,
                            efectivoMostradorMXN: cashSummary.efectivoCounterMXN,
                            efectivoEgresosMXN: cashExpensesEfectivo,
                            transferenciaMXN: cashSummary.byMethod?.Transferencia || 0,
                            tarjetaMXN: cashSummary.byMethod?.Tarjeta || 0,
                            transferenciaTarjetaMXN:
                              (cashSummary.byMethod?.Transferencia || 0) +
                              (cashSummary.byMethod?.Tarjeta || 0),
                            gastosMXN: cashSummary.totalExpenses,
                            efectivoEsperadoMXN: expectedCashInDrawer,
                            efectivoContadoMXN: countedCashNum,
                            diferenciaMXN: cashDifference,
                            fondoSiguienteTurnoMXN: effectiveNextShiftFloatMXN,
                            efectivoRetirarMXN: cashToWithdrawMXN,
                            aguasSistema: expectedWaterStock,
                            aguasFisicas: countedWaterNum,
                          },
                        },
                        gymConfig?.hardwareConfig?.printer
                      ).then((res) => {
                        if (res?.message) showTempMessage(res.message);
                      })
                    }
                    className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-white hover:border-zinc-500 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" /> Imprimir Corte
                  </button>

                  {canViewCharts && (
                    <button
                      type="button"
                      onClick={() =>
                        exportCashRegisterToCSV({
                          transactions: visibleTransactions,
                          expenses: visibleExpenses,
                          shiftHistory,
                          cashSummary,
                        })
                      }
                      className="whitespace-nowrap rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer"
                    >
                      Exportar CSV
                    </button>
                  )}
                </div>
              </div>

              {/* Desglose Contable Exacto de 8 Conceptos */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-7 rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-[#27272A] pb-2">
                    <span className="font-extrabold uppercase tracking-wider text-zinc-300">
                      Desglose de Efectivo en Cajón
                    </span>
                    <span className="font-mono font-bold text-zinc-400">
                      Turno {resolvedShift}
                    </span>
                  </div>

                  {/* 1. + Fondo Inicial */}
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="corte-fondo-inicial" className="font-semibold text-zinc-300">
                      1. + Fondo inicial en caja
                    </label>
                    <input
                      id="corte-fondo-inicial"
                      type="number"
                      min={0}
                      value={
                        initialFloatOverrideInput === null
                          ? String(fondoInicialMXN)
                          : initialFloatOverrideInput
                      }
                      onChange={(e) => setInitialFloatOverrideInput(e.target.value)}
                      className="w-32 rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1 text-right font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                    />
                  </div>

                  {/* 2. + Ingresos en Efectivo (Membresías + Productos) */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-zinc-300">
                        2. + Ingresos en Efectivo (Membresías + Productos)
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Membresías {formatMXN(cashSummary.efectivoMembershipsMXN || 0)} · Productos{' '}
                        {formatMXN(cashSummary.efectivoCounterMXN || 0)}
                      </div>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-emerald-400 shrink-0">
                      +{formatMXN(efectivoIngresosTotal)}
                    </span>
                  </div>

                  {/* 3. - Egresos en Efectivo */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-300">
                      3. - Egresos / Salidas en Efectivo
                    </span>
                    <span className="font-mono text-sm font-extrabold text-red-400 shrink-0">
                      -{formatMXN(cashExpensesEfectivo)}
                    </span>
                  </div>

                  {/* 4. = Efectivo Total Esperado en Cajón */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E10600]/50 bg-[#18181B] text-white px-3.5 py-2.5">
                    <span className="text-xs font-extrabold uppercase tracking-wider">
                      4. = Efectivo Total Esperado en Cajón
                    </span>
                    <span className="font-mono text-base font-black text-[#E10600]">
                      {formatMXN(expectedCashInDrawer)}
                    </span>
                  </div>
                </div>

                {/* Bloque derecho: Fondo siguiente turno, Retiro y Pagos Digitales */}
                <div className="lg:col-span-5 grid grid-cols-1 gap-3">
                  {/* 7. Fondo siguiente turno vs Efectivo a retirar */}
                  <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-2.5 text-xs">
                    <div className="font-extrabold uppercase tracking-wider text-zinc-300 border-b border-[#27272A] pb-2">
                      7. Fondo Siguiente Turno vs Retiro
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="corte-fondo-siguiente" className="font-semibold text-zinc-300">
                        Fondo dejado en caja
                      </label>
                      <input
                        id="corte-fondo-siguiente"
                        type="number"
                        min={0}
                        value={
                          nextShiftFloatInput === null
                            ? String(effectiveFondoInicialMXN)
                            : nextShiftFloatInput
                        }
                        onChange={(e) => setNextShiftFloatInput(e.target.value)}
                        className="w-32 rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1 text-right font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2">
                      <span className="font-extrabold text-emerald-300">Efectivo a Retirar</span>
                      <span className="font-mono text-base font-extrabold text-emerald-300">
                        {formatMXN(cashToWithdrawMXN)}
                      </span>
                    </div>
                  </div>

                  {/* 8. Digitales (Transferencia y Tarjeta) */}
                  <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between border-b border-[#27272A] pb-1.5">
                      <span className="font-extrabold uppercase tracking-wider text-zinc-300">
                        8. Pagos Digitales (No suman a caja física)
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-[#111114] border border-[#27272A] px-3 py-2">
                        <div className="text-[11px] font-semibold text-zinc-400">Transferencia</div>
                        <div className="font-mono text-sm font-extrabold text-sky-400">
                          {formatMXN(cashSummary.byMethod?.Transferencia || 0)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#111114] border border-[#27272A] px-3 py-2">
                        <div className="text-[11px] font-semibold text-zinc-400">Tarjeta</div>
                        <div className="font-mono text-sm font-extrabold text-violet-400">
                          {formatMXN(cashSummary.byMethod?.Tarjeta || 0)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Arqueo: 5. Efectivo Físico Contado, 6. Diferencia y Aguas */}
              <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-zinc-200">
                      5. Efectivo físico contado en cajón ($ MXN) *
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="number"
                        min={0}
                        value={physicalCashInput}
                        onChange={(e) => setPhysicalCashInput(e.target.value)}
                        placeholder={String(expectedCashInDrawer)}
                        className="w-44 rounded-xl border border-[#27272A] bg-[#111114] px-3.5 py-2 text-sm font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                      />
                      {cashDifference !== null && (
                        <span
                          className={`rounded-xl px-3 py-1.5 text-xs font-mono font-extrabold ${
                            cashDifference === 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : cashDifference > 0
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-[#E10600]/20 text-red-300'
                          }`}
                        >
                          6. Diferencia:{' '}
                          {cashDifference === 0
                            ? '$0.00 (Cuadra exacto ✓)'
                            : cashDifference > 0
                            ? `+${formatMXN(cashDifference)} sobrante`
                            : `${formatMXN(cashDifference)} faltante`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-zinc-200">
                      Conteo físico de aguas restantes (Sistema: {expectedWaterStock}) *
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="number"
                        min={0}
                        value={waterCountInput}
                        onChange={(e) => setWaterCountInput(e.target.value)}
                        placeholder={String(expectedWaterStock)}
                        className="w-40 rounded-xl border border-[#27272A] bg-[#111114] px-3.5 py-2 text-sm font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                      />
                      {waterDifference !== null && (
                        <span
                          className={`rounded-xl px-3 py-1.5 text-xs font-mono font-extrabold ${
                            waterDifference === 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : waterDifference > 0
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-[#E10600]/20 text-red-300'
                          }`}
                        >
                          {waterDifference === 0
                            ? 'Inventario de aguas exacto ✓'
                            : waterDifference > 0
                            ? `+${waterDifference} sobrante(s)`
                            : `${waterDifference} faltante(s)`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    {isAdmin ? (
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={adminCloseWithoutCount}
                          onChange={(e) => setAdminCloseWithoutCount(e.target.checked)}
                          className="h-4 w-4 accent-[#E10600]"
                        />
                        <span>Cerrar turno sin conteo final (Excepción Admin)</span>
                      </label>
                    ) : (
                      <p className="text-[11px] font-semibold text-zinc-400">
                        {hasClosingCounts
                          ? 'Conteos listos para cierre.'
                          : 'Captura efectivo contado y aguas restantes para habilitar el corte.'}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseCutAction}
                    disabled={
                      !isCashOpen ||
                      isClosingCut ||
                      (visibleTransactions.length === 0 && visibleExpenses.length === 0) ||
                      (!hasClosingCounts && !canCloseWithoutCount)
                    }
                    className="whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-black text-white disabled:opacity-40 hover:bg-red-700 cursor-pointer"
                  >
                    {isClosingCut ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                        <span>Procesando...</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-4 w-4" />
                        <span>Realizar Corte de Caja</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Historial de Cortes Anteriores */}
              <div className="space-y-2.5">
                <h2 className="text-sm font-extrabold text-white">
                  Historial de Cortes Anteriores ({shiftHistory.length})
                </h2>
                {shiftHistory.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4 text-center border border-[#27272A] rounded-xl">
                    Aún no hay cortes cerrados en el historial.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 max-w-5xl max-h-96 overflow-y-auto pr-1">
                    {shiftHistory.map((cut) => {
                      const isEditingCut = editingCutId === cut.id;
                      const cutIsoMatch = String(cut.fechaISO || cut.fecha || '').match(/\d{4}-\d{2}-\d{2}/);
                      const cutDateTitle = cutIsoMatch
                        ? new Date(`${cutIsoMatch[0]}T12:00:00`).toLocaleDateString('es-MX', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : cut.fecha || 'Corte';
                      const cutHoraMatch = String(cut.horaCierre || cut.fecha || '').match(/\d{2}:\d{2}/);
                      const cutMetaLabel = [cut.turno || '', cutHoraMatch ? `Cierre ${cutHoraMatch[0]}` : '', cut.trabajadorNombre || '']
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <div
                          key={cut.id}
                          className="rounded-xl border border-[#27272A] bg-[#09090B] p-3.5 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base sm:text-lg font-black text-white capitalize leading-tight">
                                  {cutDateTitle}
                                </h3>
                                {cut.cierreSinConteoFinal && (
                                  <span className="rounded-md bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                                    Sin conteo final
                                  </span>
                                )}
                              </div>
                              {cutMetaLabel && (
                                <div className="text-[11px] font-semibold text-zinc-400 mt-0.5">
                                  {cutMetaLabel}
                                </div>
                              )}
                              <div className="text-[11px] text-zinc-400 mt-1">
                                Fondo {formatMXN(cut.fondoInicialMXN || 0)} · Memb. {formatMXN(cut.membresiasMXN)} · Prod. {formatMXN(cut.mostradorMXN)} · Egresos {formatMXN(cut.gastosMXN)}
                                {cut.efectivoRetirarMXN !== undefined
                                  ? ` · Retiro ${formatMXN(cut.efectivoRetirarMXN)}`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-base font-black text-white">
                                {formatMXN(cut.netoMXN)}
                              </span>
                              {canDeleteHistory && onUpdateClosedCut && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingCut) {
                                      setEditingCutId(null);
                                    } else {
                                      setEditingCutId(cut.id);
                                      setCutNetoDraft(String(cut.netoMXN ?? 0));
                                      setCutNoteDraft(cut.notaAjuste || '');
                                    }
                                  }}
                                  className="rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-zinc-500 cursor-pointer"
                                >
                                  {isEditingCut ? 'Cancelar' : 'Ajustar'}
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditingCut && (
                            <div className="pt-2 border-t border-[#27272A] flex flex-wrap items-center gap-2">
                              <input
                                type="number"
                                value={cutNetoDraft}
                                onChange={(e) => setCutNetoDraft(e.target.value)}
                                className="w-28 rounded-lg border border-[#27272A] bg-[#111114] px-2 py-1 text-xs font-mono font-bold text-white"
                              />
                              <input
                                type="text"
                                value={cutNoteDraft}
                                onChange={(e) => setCutNoteDraft(e.target.value)}
                                placeholder="Motivo del ajuste..."
                                className="flex-1 min-w-[140px] rounded-lg border border-[#27272A] bg-[#111114] px-2 py-1 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    onUpdateClosedCut?.({
                                      cutId: cut.id,
                                      netoMXN: Number(cutNetoDraft),
                                      notaAjuste: cutNoteDraft,
                                    });
                                    setEditingCutId(null);
                                    showTempMessage(`Corte ${cut.id} actualizado.`);
                                  } catch (err) {
                                    showTempMessage(err?.message || 'Error al ajustar corte.', true);
                                  }
                                }}
                                className="rounded-lg bg-[#E10600] px-3 py-1 text-xs font-bold text-white cursor-pointer"
                              >
                                Guardar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Conteo Final de Aguas al Cierre */}
              <div className="rounded-2xl border border-[#27272A] bg-[#09090B] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <ProductCategoryBadge
                      category="agua"
                      customImage={waterProducts[0]?.imagenUrl}
                      productName="Aguas"
                      className="h-11 w-11 rounded-xl shrink-0"
                      iconClassName="h-8 w-8"
                    />
                    <div>
                      <h2 className="text-sm font-extrabold text-white">
                        Conteo físico final de aguas
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Stock esperado en sistema:{' '}
                        <strong className="font-mono text-white">
                          {expectedWaterStock} botella(s)
                        </strong>
                        {waterProducts.length > 0 && (
                          <span className="text-zinc-500">
                            {' '}
                            ({waterProducts.map((w) => `${w.nombre}: ${w.stock}`).join(' · ')})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {waterDifference !== null && (
                    <span
                      className={`rounded-xl px-3 py-1.5 text-xs font-mono font-extrabold ${
                        waterDifference === 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : waterDifference < 0
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-sky-500/20 text-sky-300'
                      }`}
                    >
                      {waterDifference === 0
                        ? 'Diferencia: 0 (Cuadra exacto ✓)'
                        : waterDifference < 0
                        ? `Diferencia: ${Math.abs(waterDifference)} botella(s) consumidas / sin registrar${
                            waterUnitRefPrice > 0
                              ? ` (~${formatMXN(Math.abs(waterDifference) * waterUnitRefPrice)} ref.)`
                              : ''
                          }`
                        : `Diferencia: +${waterDifference} botella(s) excedente vs sistema`}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 space-y-1">
                    <label
                      htmlFor="caja-water-closing-count"
                      className="block text-xs font-bold text-zinc-200"
                    >
                      Aguas restantes al cierre (conteo físico)
                    </label>
                    <input
                      id="caja-water-closing-count"
                      type="number"
                      min={0}
                      value={waterCountInput}
                      onChange={(e) => setWaterCountInput(e.target.value)}
                      placeholder={String(expectedWaterStock)}
                      className="w-full sm:w-56 rounded-xl border border-[#27272A] bg-[#111114] px-3.5 py-2 text-sm font-mono font-bold text-white focus:border-[#E10600] focus:outline-none"
                    />
                  </div>
                  <div className="text-[11px] text-zinc-400 max-w-md">
                    Anota cuántas aguas quedaron físicamente en refrigerador para detectar botellas
                    vendidas sin cobro o por cuadrar al final del turno.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANEL 2: MOVIMIENTOS Y GASTOS */}
          {activeCajaTab === 'movimientos' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-black text-white">Movimientos y Gastos de Caja</h1>
                  <p className="text-xs text-zinc-400">
                    Consulta entradas y salidas del día actual o registra un gasto operativo.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMovDateFilter(todayISO)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      movDateFilter === todayISO
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:text-white'
                    }`}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovDateFilter(yesterdayISO)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      movDateFilter === yesterdayISO
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:text-white'
                    }`}
                  >
                    Ayer
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovDateFilter('all')}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      movDateFilter === 'all'
                        ? 'border-[#E10600] bg-[#E10600] text-white'
                        : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:text-white'
                    }`}
                  >
                    Todos
                  </button>
                  <input
                    type="date"
                    value={movDateFilter === 'all' ? '' : movDateFilter}
                    onChange={(e) => setMovDateFilter(e.target.value || 'all')}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-xs">
                <div className="flex gap-1.5">
                  {[
                    { id: 'todos', label: 'Todos' },
                    { id: 'entradas', label: 'Entradas' },
                    { id: 'salidas', label: 'Salidas / Gastos' },
                  ].map((ft) => (
                    <button
                      key={ft.id}
                      type="button"
                      onClick={() => setMovTypeFilter(ft.id)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        movTypeFilter === ft.id
                          ? 'border-[#E10600] bg-[#E10600] text-white'
                          : 'border-transparent text-zinc-400 hover:text-white'
                      }`}
                    >
                      {ft.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 font-mono font-bold">
                  <span className="text-emerald-400">+{formatMXN(movementTotals.inflows)}</span>
                  <span className="text-red-400">-{formatMXN(movementTotals.outflows)}</span>
                  <span className="text-white">Neto: {formatMXN(movementTotals.net)}</span>
                </div>
              </div>

              {combinedMovements.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center border border-[#27272A] rounded-xl bg-[#09090B]">
                  No hay movimientos registrados para esta fecha.
                </p>
              ) : (
                <>
                  {/* Tarjetas Móvil Movimientos */}
                  <div className="md:hidden space-y-3 max-h-[460px] overflow-y-auto">
                    {combinedMovements.map((m) => (
                      <div
                        key={`mob-${m.id}`}
                        className={`rounded-xl border border-[#27272A] p-4 space-y-2 bg-[#09090B] ${
                          m.anulada ? 'opacity-50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              m.kind === 'entrada'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                : 'bg-[#E10600]/15 text-red-300 border border-[#E10600]/35'
                            }`}
                          >
                            {m.kind === 'entrada' ? 'Entrada' : 'Salida'} · {m.origen}
                          </span>
                          <span
                            className={`font-mono text-sm font-extrabold ${
                              m.anulada
                                ? 'line-through text-zinc-500'
                                : m.kind === 'entrada'
                                ? 'text-emerald-400'
                                : 'text-red-400'
                            }`}
                          >
                            {m.kind === 'entrada' ? '+' : '-'}
                            {formatMXN(m.montoMXN)}
                          </span>
                        </div>
                        <div className={m.anulada ? 'line-through text-xs text-zinc-500' : 'text-xs font-bold text-white'}>
                          {m.concepto}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 pt-1 border-t border-[#27272A]">
                          <span>{m.fecha} · {m.hora} · {m.metodo}</span>
                          <RoleBadge nombre={m.operador} rol={m.operadorRol} showRoleText={false} />
                        </div>
                        {canDeleteHistory &&
                          !m.anulada &&
                          m.kind === 'entrada' &&
                          m.origen === 'Mostrador' &&
                          onCancelPosSale && (
                            <div className="pt-1">
                              {confirmVoidId === m.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onCancelPosSale(m.id);
                                    setConfirmVoidId(null);
                                  }}
                                  className="w-full min-h-[44px] rounded-xl bg-[#E10600] px-3 py-2 text-xs font-bold text-white cursor-pointer"
                                >
                                  Confirmar anular
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmVoidId(m.id)}
                                  className="w-full min-h-[44px] rounded-xl border border-[#27272A] bg-[#111114] px-3 py-2 text-xs font-bold text-zinc-300 cursor-pointer"
                                >
                                  Anular venta
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    ))}
                  </div>

                  {/* Tabla Escritorio Movimientos */}
                  <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-[#27272A] bg-[#09090B] max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#27272A] bg-[#111114] text-[11px] font-bold uppercase text-zinc-400">
                          <th className="py-2 px-3">Fecha / Hora</th>
                          <th className="py-2 px-3">Tipo</th>
                          <th className="py-2 px-3">Concepto</th>
                          <th className="py-2 px-3">Operador</th>
                          <th className="py-2 px-3 text-right">Monto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#27272A]">
                        {combinedMovements.map((m) => (
                          <tr key={m.id} className={m.anulada ? 'opacity-50' : ''}>
                            <td className="py-2 px-3 font-mono text-zinc-400 whitespace-nowrap">
                              {m.fecha} · {m.hora}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  m.kind === 'entrada'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                    : 'bg-[#E10600]/15 text-red-300 border border-[#E10600]/35'
                                }`}
                              >
                                {m.kind === 'entrada' ? 'Entrada' : 'Salida'} · {m.origen}
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              <div className={m.anulada ? 'line-through text-zinc-500' : 'font-semibold text-white'}>
                                {m.concepto}
                              </div>
                              <div className="text-[11px] text-zinc-400">{m.metodo}</div>
                            </td>
                            <td className="py-2 px-3 text-zinc-300">
                              <RoleBadge
                                nombre={m.operador}
                                rol={m.operadorRol}
                                showRoleText={false}
                              />
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="font-mono font-extrabold">
                                <span
                                  className={
                                    m.anulada
                                      ? 'line-through text-zinc-500'
                                      : m.kind === 'entrada'
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }
                                >
                                  {m.kind === 'entrada' ? '+' : '-'}
                                  {formatMXN(m.montoMXN)}
                                </span>
                              </div>
                              {canDeleteHistory &&
                                !m.anulada &&
                                m.kind === 'entrada' &&
                                m.origen === 'Mostrador' &&
                                onCancelPosSale && (
                                  <div className="mt-1">
                                    {confirmVoidId === m.id ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onCancelPosSale(m.id);
                                          setConfirmVoidId(null);
                                        }}
                                        className="rounded bg-[#E10600] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                                      >
                                        Confirmar anular
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmVoidId(m.id)}
                                        className="text-[10px] font-semibold text-zinc-400 underline hover:text-white cursor-pointer"
                                      >
                                        Anular
                                      </button>
                                    )}
                                  </div>
                                )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* PANEL 1 (TOP): 1. COBRAR (MOSTRADOR) */}
          {activeCajaTab === 'inventario' && (
            <>
              {hasPendingMembershipInCart && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E10600]/45 bg-[#E10600]/15 px-3.5 py-2 text-xs font-bold text-red-200">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#E10600] animate-pulse shrink-0" />
                    Cobro pendiente listo en Ticket de Venta. Verifica el método de pago y pulsa Confirmar Cobro.
                  </span>
                </div>
              )}
              <CounterPOSPage
                embedded
                hideSubTabs
                gymName={gymConfig?.nombreGym || gymConfig?.nombreGimnasio || 'BLACK HORSE'}
                products={activeProducts}
                inventoryMovements={inventoryMovements}
                transactions={transactions}
                shiftHistory={shiftHistory}
                externalCart={posCart}
                onExternalCartChange={onPosCartChange}
                theme={theme}
                currentShift={resolvedShift}
                isCashOpen={isCashOpen}
                onGoToOpenCash={() => setActiveCajaTab('corte')}
                isAdmin={isAdmin}
                initialPosTab={initialPosTab}
                onClearInitialPosTab={onClearInitialPosTab}
                onSaveProduct={onSaveProduct}
                onDeleteProduct={onDeleteProduct}
                onCompleteSale={onCompleteSale}
                onSubmitPhysicalCount={onSubmitPhysicalCount}
                onRegisterPurchaseOrExpense={onRegisterPurchaseOrExpense}
              />
            </>
          )}

          {/* PANEL 7: TOTAL DE MENSUALIDADES (DÍA / POR FECHA — SOLO ADMIN) */}
          {activeCajaTab === 'mensualidades' && isOwnerAdmin && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-extrabold text-neutral-950">
                    Total de Mensualidades (Día / Por Fecha)
                  </h1>
                  <p className="text-xs text-neutral-500">
                    Desglose de cobros y renovaciones de membresías por fecha exacta o rango.
                  </p>
                </div>

                {onGoToMembers && (
                  <button
                    type="button"
                    onClick={onGoToMembers}
                    className="rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-bold text-neutral-900 hover:border-neutral-950 cursor-pointer"
                  >
                    Ir al padrón de socios →
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-neutral-950 bg-neutral-950 text-white p-4">
                  <div className="text-[11px] font-bold uppercase text-neutral-300">
                    Cobrado hoy ({todayISO})
                  </div>
                  <div className="font-mono text-2xl font-black mt-0.5">
                    {formatMXN(membershipsTodayTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                  <div className="text-[11px] font-bold uppercase text-neutral-500">
                    Total en fecha / rango
                  </div>
                  <div className="font-mono text-2xl font-black text-emerald-700 mt-0.5">
                    {formatMXN(filteredMembershipTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                  <div className="text-[11px] font-bold uppercase text-neutral-500">
                    Socios que pagaron
                  </div>
                  <div className="font-mono text-2xl font-black text-neutral-950 mt-0.5">
                    {filteredMembershipEntries.length}
                  </div>
                </div>
              </div>

              {/* Date / Range Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMemDateStart(todayISO);
                      setMemDateEnd(todayISO);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      memDateStart === todayISO && memDateEnd === todayISO
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMemDateStart(yesterdayISO);
                      setMemDateEnd(yesterdayISO);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      memDateStart === yesterdayISO && memDateEnd === yesterdayISO
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    Ayer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMemDateStart(weekAgoISO);
                      setMemDateEnd(todayISO);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      memDateStart === weekAgoISO && memDateEnd === todayISO
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    Últimos 7 días
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMemDateStart(monthStartISO);
                      setMemDateEnd(todayISO);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      memDateStart === monthStartISO && memDateEnd === todayISO
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700'
                    }`}
                  >
                    Este mes
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-neutral-600">De:</span>
                  <input
                    type="date"
                    value={memDateStart}
                    onChange={(e) => setMemDateStart(e.target.value)}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 font-mono text-neutral-950"
                  />
                  <span className="font-semibold text-neutral-600">a:</span>
                  <input
                    type="date"
                    value={memDateEnd}
                    onChange={(e) => setMemDateEnd(e.target.value)}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 font-mono text-neutral-950"
                  />
                </div>
              </div>

              {filteredMembershipEntries.length === 0 ? (
                <p className="text-xs text-neutral-400 py-8 text-center border border-neutral-200 rounded-xl">
                  No se registraron cobros de mensualidades en ese periodo.
                </p>
              ) : (
                <>
                  {/* Tarjetas Móvil Total Mensualidades */}
                  <div className="md:hidden space-y-3 max-h-96 overflow-y-auto">
                    {filteredMembershipEntries.map((row) => (
                      <div
                        key={`mob-mem-${row.id}-${row.fecha}`}
                        className="rounded-xl border border-neutral-200 bg-white p-4 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-bold text-xs text-neutral-950 flex items-center gap-1.5 min-w-0">
                            <CreditCard className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                            <span className="truncate">{row.memberNombre}</span>
                          </div>
                          <span className="font-mono text-sm font-extrabold text-emerald-700 shrink-0">
                            {formatMXN(row.montoMXN)}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-600">{row.concepto}</div>
                        <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1 border-t border-neutral-100">
                          <span>{row.fecha} · {row.hora} · {row.metodo}</span>
                          <span>{row.operador}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tabla Escritorio */}
                  <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-neutral-200 max-h-80 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase text-neutral-500">
                          <th className="py-2 px-3">Fecha / Hora</th>
                          <th className="py-2 px-3">Socio / Plan</th>
                          <th className="py-2 px-3">Método</th>
                          <th className="py-2 px-3">Operador</th>
                          <th className="py-2 px-3 text-right">Monto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {filteredMembershipEntries.map((row) => (
                          <tr key={`${row.id}-${row.fecha}`}>
                            <td className="py-2 px-3 font-mono text-neutral-600 whitespace-nowrap">
                              {row.fecha} · {row.hora}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-bold text-neutral-950 flex items-center gap-1.5">
                                <CreditCard className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                                {row.memberNombre}
                              </div>
                              <div className="text-[11px] text-neutral-500">{row.concepto}</div>
                            </td>
                            <td className="py-2 px-3 text-neutral-700">{row.metodo}</td>
                            <td className="py-2 px-3 text-neutral-600">{row.operador}</td>
                            <td className="py-2 px-3 text-right font-mono font-extrabold text-emerald-700">
                              {formatMXN(row.montoMXN)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Modal Rápido 4 Campos: - Registrar Gasto (Caja Chica -> Corte + P&L) */}
      {quickExpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Registrar Gasto de Caja Chica"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => {
            if (!isSavingQuickExp) setQuickExpOpen(false);
          }}
        >
          <form
            onSubmit={handleQuickExpenseSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#27272A] bg-[#111114] text-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
              <div>
                <h3 className="text-base font-black text-white">Registrar Gasto</h3>
                <p className="text-[11px] text-zinc-400">
                  Se refleja en el Corte del Turno (si es efectivo) y en Estado de Resultados
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingQuickExp}
                onClick={() => setQuickExpOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#18181B] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {quickExpError && (
              <div className="rounded-xl border border-[#E10600]/45 bg-[#E10600]/15 px-3 py-2 text-xs font-bold text-red-200">
                {quickExpError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Concepto</label>
                <input
                  type="text"
                  required
                  value={quickExpConcept}
                  onChange={(e) => setQuickExpConcept(e.target.value)}
                  placeholder="Ej. Jabón y cloro, Recibo de luz CFE, Garrafones"
                  className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-semibold text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Monto ($ MXN)
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={quickExpAmount}
                  onChange={(e) => setQuickExpAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-sm font-mono font-bold text-white placeholder-zinc-500 focus:border-[#E10600] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Categoría</label>
                <select
                  value={quickExpCategory}
                  onChange={(e) => setQuickExpCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs font-bold text-white focus:border-[#E10600] focus:outline-none"
                >
                  {PNL_EXPENSE_CATEGORY_ITEMS.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Método / Origen
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PNL_PAYMENT_METHODS.map((pm) => {
                    const active = quickExpPaymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setQuickExpPaymentMethod(pm.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
                          active
                            ? 'border-[#E10600] bg-[#E10600] text-white shadow-xs'
                            : 'border-[#27272A] bg-[#09090B] text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {pm.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#27272A]">
              <button
                type="button"
                disabled={isSavingQuickExp}
                onClick={() => setQuickExpOpen(false)}
                className="rounded-xl border border-[#27272A] bg-[#09090B] px-4 py-2 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingQuickExp}
                className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-black text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isSavingQuickExp ? 'Procesando...' : 'Guardar Gasto'}
              </button>
            </div>
          </form>
        </div>
      )}

      {prioritizeCheckoutTop && financialOverviewSection}
    </div>
  );
}

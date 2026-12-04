import { Router } from 'express';
import { store } from '../db/store.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { checkIdempotency, saveIdempotency } from '../utils/idempotency.js';
import { toISODate } from '../utils/memberUtils.js';
import { filterByGym, resolveGymId } from '../utils/tenant.js';

const VALID_CATEGORIES = new Set(['bebidas', 'suplementos', 'scoops', 'ropa']);
const VALID_METHODS = new Set(['efectivo', 'transferencia', 'tarjeta']);
const VALID_SHIFTS = new Set(['Matutino', 'Vespertino', 'Fin de semana']);

function normalizeShiftName(value) {
  const clean = String(value || '').trim();
  return VALID_SHIFTS.has(clean) ? clean : 'Matutino';
}

export function summarizeCashRegister(cashRegister) {
  const movements = cashRegister?.movements || [];
  const expenses = cashRegister?.expenses || [];

  let membresiasMXN = 0;
  let mostradorMXN = 0;
  const porMetodo = { efectivo: 0, transferencia: 0, tarjeta: 0 };

  for (const m of movements) {
    if (m.anulada) continue;
    const amt = Number(m.montoMXN) || 0;
    if (m.tipo === 'mostrador') {
      mostradorMXN += amt;
    } else {
      membresiasMXN += amt;
    }
    if (porMetodo[m.metodo] !== undefined) {
      porMetodo[m.metodo] += amt;
    }
  }

  const gastosMXN = expenses.reduce((sum, e) => sum + (Number(e.montoMXN) || 0), 0);
  const totalBrutoMXN = membresiasMXN + mostradorMXN;
  const totalNetoMXN = totalBrutoMXN - gastosMXN;

  return {
    currentShiftId: cashRegister.currentShiftId,
    isOpen: cashRegister?.isOpen !== false,
    turnoActual: normalizeShiftName(cashRegister?.turnoActual),
    fondoInicialMXN: Math.max(0, Number(cashRegister?.fondoInicialMXN) || 0),
    trabajadorNombre: cashRegister?.trabajadorNombre || 'Recepción',
    openedAt: cashRegister.openedAt,
    closedAt: cashRegister?.closedAt || null,
    membresiasMXN,
    mostradorMXN,
    gastosMXN,
    totalBrutoMXN,
    totalNetoMXN,
    porMetodo,
    movements,
    expenses,
  };
}

function pushInventoryMovement(draft, entry) {
  if (!Array.isArray(draft.inventoryMovements)) {
    draft.inventoryMovements = [];
  }
  const nowIso = new Date().toISOString();
  draft.inventoryMovements.unshift({
    id: `INV-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
    fecha: toISODate(),
    hora: nowIso.slice(11, 19),
    ...entry,
  });
  draft.inventoryMovements = draft.inventoryMovements.slice(0, 200);
}

function getActorLabel(req) {
  const name = typeof req.headers['x-user-name'] === 'string' ? req.headers['x-user-name'].trim() : '';
  const role = typeof req.headers['x-user-role'] === 'string' ? req.headers['x-user-role'].trim() : 'Admin';
  return name ? `${name} (${role})` : role;
}

export function createPosAndCashRouter() {
  const router = Router();

  // ---------------- PRODUCTS ----------------
  router.get(
    '/products',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const onlyActive = req.query.activo === 'true';
      const categoria = req.query.categoria ? String(req.query.categoria).toLowerCase() : '';

      let products = filterByGym(data.products || [], gymId);
      if (onlyActive) {
        products = products.filter((p) => p.activo !== false);
      }
      if (categoria && VALID_CATEGORIES.has(categoria)) {
        products = products.filter((p) => p.categoria === categoria);
      }

      res.json({ ok: true, total: products.length, products });
    })
  );

  router.post(
    '/products',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
      const categoria = String(body.categoria || 'bebidas').toLowerCase();
      const precioMXN = Number(body.precioMXN);
      const stock = Number(body.stock ?? 0);

      if (!nombre) {
        throw new AppError('El nombre del producto es obligatorio.', 400, 'MISSING_PRODUCT_NAME');
      }
      if (!VALID_CATEGORIES.has(categoria)) {
        throw new AppError(
          'categoria debe ser "bebidas", "suplementos", "scoops" o "ropa".',
          400,
          'INVALID_CATEGORY'
        );
      }
      if (!Number.isFinite(precioMXN) || precioMXN <= 0) {
        throw new AppError('precioMXN debe ser mayor a 0.', 400, 'INVALID_PRICE');
      }
      if (!Number.isFinite(stock) || stock < 0) {
        throw new AppError('stock debe ser >= 0.', 400, 'INVALID_STOCK');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const product = await store.update((draft) => {
        const newProd = {
          id: `PRD-${Date.now().toString().slice(-4)}`,
          gym_id: gymId,
          nombre,
          categoria,
          precioMXN,
          stock: Math.round(stock),
          stockMinimo: Math.max(1, Number(body.stockMinimo) || 5),
          ...(categoria === 'scoops'
            ? {
                unidadesPorEnvase: Math.max(1, Number(body.unidadesPorEnvase) || 30),
                stockScoops: Math.round(
                  body.stockScoops !== undefined ? Number(body.stockScoops) : stock
                ),
              }
            : {}),
          imagenUrl: typeof body.imagenUrl === 'string' ? body.imagenUrl.trim() : '',
          activo: body.activo !== false,
        };

        draft.products.unshift(newProd);
        pushInventoryMovement(draft, {
          tipo: 'Entrada de producto',
          productId: newProd.id,
          productoNombre: newProd.nombre,
          cantidad: newProd.stock,
          stockAnterior: 0,
          stockNuevo: newProd.stock,
          usuario: getActorLabel(req),
          referenciaId: newProd.id,
          detalle: `Alta de mercancía (${newProd.stock} unidades)`,
        });
        return { state: draft, result: newProd };
      });

      res.status(201).json({ ok: true, product });
    })
  );

  router.patch(
    '/products/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const body = req.body || {};

      if (body.categoria !== undefined && !VALID_CATEGORIES.has(String(body.categoria).toLowerCase())) {
        throw new AppError('Categoría inválida.', 400, 'INVALID_CATEGORY');
      }

      const updated = await store.update((draft) => {
        const idx = draft.products.findIndex((p) => p.id === id);
        if (idx === -1) {
          throw new AppError(`Producto no encontrado: ${id}`, 404, 'PRODUCT_NOT_FOUND');
        }

        const prevStock = Number(draft.products[idx].stock) || 0;
        const next = { ...draft.products[idx] };
        if (typeof body.nombre === 'string' && body.nombre.trim()) next.nombre = body.nombre.trim();
        if (body.categoria !== undefined) next.categoria = String(body.categoria).toLowerCase();
        if (body.precioMXN !== undefined) {
          const p = Number(body.precioMXN);
          if (!Number.isFinite(p) || p <= 0) throw new AppError('precioMXN inválido.', 400, 'INVALID_PRICE');
          next.precioMXN = p;
        }
        if (body.stock !== undefined) {
          const s = Number(body.stock);
          if (!Number.isFinite(s) || s < 0) throw new AppError('stock inválido.', 400, 'INVALID_STOCK');
          next.stock = Math.round(s);
          if (next.categoria === 'scoops') next.stockScoops = next.stock;
        }
        if (body.sumarStock !== undefined) {
          const add = Number(body.sumarStock);
          if (!Number.isFinite(add) || add <= 0) {
            throw new AppError('sumarStock debe ser mayor a 0.', 400, 'INVALID_RESTOCK');
          }
          next.stock = (Number(next.stock) || 0) + Math.round(add);
          if (next.categoria === 'scoops') next.stockScoops = next.stock;
        }
        if (body.stockScoops !== undefined) {
          const ss = Math.max(0, Math.round(Number(body.stockScoops) || 0));
          next.stockScoops = ss;
          next.stock = ss;
        }
        if (body.unidadesPorEnvase !== undefined) {
          next.unidadesPorEnvase = Math.max(1, Math.round(Number(body.unidadesPorEnvase) || 30));
        }
        if (body.stockMinimo !== undefined) {
          next.stockMinimo = Math.max(0, Math.round(Number(body.stockMinimo) || 0));
        }
        if (typeof body.imagenUrl === 'string') next.imagenUrl = body.imagenUrl.trim();
        if (typeof body.activo === 'boolean') next.activo = body.activo;

        draft.products[idx] = next;
        if (body.sumarStock !== undefined) {
          const added = Math.round(Number(body.sumarStock));
          pushInventoryMovement(draft, {
            tipo: 'Entrada de producto',
            productId: next.id,
            productoNombre: next.nombre,
            cantidad: added,
            stockAnterior: prevStock,
            stockNuevo: next.stock,
            usuario: getActorLabel(req),
            referenciaId: next.id,
            detalle: `Resurtido de stock (+${added})`,
          });
        } else if (next.stock !== prevStock) {
          pushInventoryMovement(draft, {
            tipo: 'Ajuste por modificación',
            productId: next.id,
            productoNombre: next.nombre,
            cantidad: next.stock - prevStock,
            stockAnterior: prevStock,
            stockNuevo: next.stock,
            usuario: getActorLabel(req),
            referenciaId: next.id,
            detalle: `Edición manual (${prevStock} → ${next.stock})`,
          });
        }
        return { state: draft, result: next };
      });

      res.json({ ok: true, product: updated });
    })
  );

  // ---------------- POS SALE ----------------
  router.post(
    '/pos/sale',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const body = req.body || {};
      const items = Array.isArray(body.items) ? body.items : [];
      const metodo = String(body.metodo || 'efectivo').toLowerCase();

      if (items.length === 0) {
        throw new AppError('Debes enviar al menos un ítem en items.', 400, 'EMPTY_SALE_ITEMS');
      }
      if (!VALID_METHODS.has(metodo)) {
        throw new AppError(
          'metodo debe ser "efectivo", "transferencia" o "tarjeta".',
          400,
          'INVALID_PAYMENT_METHOD'
        );
      }

      const saleResult = await store.update((draft) => {
        const lineDetails = [];
        let totalMXN = 0;

        for (const item of items) {
          const productId = item?.productId;
          const cantidad = Math.round(Number(item?.cantidad ?? item?.qty ?? 1));

          if (!productId || !Number.isFinite(cantidad) || cantidad <= 0) {
            throw new AppError('Cada ítem requiere productId y cantidad > 0.', 400, 'INVALID_ITEM');
          }

          const prod = draft.products.find((p) => p.id === productId);
          if (!prod) {
            throw new AppError(`Producto no encontrado: ${productId}`, 404, 'PRODUCT_NOT_FOUND');
          }
          if (prod.activo === false) {
            throw new AppError(`El producto ${prod.nombre} está desactivado.`, 400, 'PRODUCT_INACTIVE');
          }

          const available =
            prod.categoria === 'scoops' && prod.stockScoops !== undefined
              ? prod.stockScoops
              : prod.stock;

          if (available < cantidad) {
            throw new AppError(
              `Stock insuficiente para ${prod.nombre} (disponible: ${available}).`,
              400,
              'INSUFFICIENT_STOCK'
            );
          }

          prod.stock = Math.max(0, available - cantidad);
          if (prod.categoria === 'scoops') {
            prod.stockScoops = prod.stock;
          }

          const subtotalMXN = prod.precioMXN * cantidad;
          totalMXN += subtotalMXN;
          lineDetails.push({
            productId: prod.id,
            nombre: prod.nombre,
            categoria: prod.categoria,
            cantidad,
            precioUnitarioMXN: prod.precioMXN,
            subtotalMXN,
            stockRestante: prod.stock,
          });
        }

        const nowIso = new Date().toISOString();
        const today = toISODate();
        const hora = nowIso.slice(11, 19);
        const concepto = lineDetails.map((l) => `${l.cantidad}× ${l.nombre}`).join(', ');
        const actor = getActorLabel(req);
        const shiftName = normalizeShiftName(body.turno || draft.cashRegister?.turnoActual);
        const gymId = resolveGymId(req, draft);

        const movement = {
          id: `MOV-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          fecha: today,
          hora,
          tipo: 'mostrador',
          concepto,
          metodo,
          montoMXN: totalMXN,
          items: lineDetails,
          turno: shiftName,
          trabajadorNombre: typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim() ? req.headers['x-user-name'].trim() : actor,
          anulada: false,
        };
        draft.cashRegister.movements.unshift(movement);
        for (const item of lineDetails) {
          pushInventoryMovement(draft, {
            tipo: 'Salida por venta',
            productId: item.productId,
            productoNombre: item.nombre,
            cantidad: -item.cantidad,
            stockAnterior: item.stockRestante + item.cantidad,
            stockNuevo: item.stockRestante,
            usuario: actor,
            referenciaId: movement.id,
            detalle: `Venta mostrador (${metodo})`,
          });
        }

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'VENTA_MOSTRADOR',
          detalle: `${concepto} — $${totalMXN} (${metodo})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            sale: movement,
            items: lineDetails,
            totalMXN,
            cashRegister: summarizeCashRegister(draft.cashRegister),
          },
        };
      });

      const payload = { ok: true, ...saleResult };
      saveIdempotency(req, 201, payload);
      res.status(201).json(payload);
    })
  );

  // ---------------- CASH REGISTER ----------------
  router.get(
    '/cash-register/current',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      const scopedCash = {
        ...data.cashRegister,
        movements: filterByGym(data.cashRegister?.movements || [], gymId),
        expenses: filterByGym(data.cashRegister?.expenses || [], gymId),
      };
      res.json({
        ok: true,
        gym_id: gymId,
        cashRegister: summarizeCashRegister(scopedCash),
      });
    })
  );

  router.post(
    '/cash-register/shift',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Permiso denegado.', 403, 'FORBIDDEN_ROLE');
      }
      const turno = normalizeShiftName(req.body?.turno);
      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const updated = await store.update((draft) => {
        draft.cashRegister.turnoActual = turno;
        const scopedCash = {
          ...draft.cashRegister,
          movements: filterByGym(draft.cashRegister?.movements || [], gymId),
          expenses: filterByGym(draft.cashRegister?.expenses || [], gymId),
        };
        return {
          state: draft,
          result: {
            turnoActual: turno,
            cashRegister: summarizeCashRegister(scopedCash),
          },
        };
      });

      res.json({ ok: true, gym_id: gymId, ...updated });
    })
  );

  router.post(
    '/cash-register/open',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').trim().toLowerCase();
      if (roleHeader === 'socio' || roleHeader === 'cliente') {
        throw new AppError('Permiso denegado.', 403, 'FORBIDDEN_ROLE');
      }
      const turno = normalizeShiftName(req.body?.turno);
      const fondoInicialMXN = Math.max(0, Math.round(Number(req.body?.fondoInicialMXN) || 0));
      const actor = getActorLabel(req);
      const userName =
        typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim()
          ? req.headers['x-user-name'].trim()
          : actor;
      const preData = await store.read();
      const gymId = resolveGymId(req, preData);
      const nowIso = new Date().toISOString();

      const opened = await store.update((draft) => {
        draft.cashRegister.isOpen = true;
        draft.cashRegister.turnoActual = turno;
        draft.cashRegister.fondoInicialMXN = fondoInicialMXN;
        draft.cashRegister.trabajadorNombre = userName;
        draft.cashRegister.openedAt = nowIso;
        draft.cashRegister.closedAt = null;
        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          timestamp: nowIso,
          accion: 'APERTURA_CAJA',
          detalle: `Caja abierta (${turno}) por ${userName} · Fondo $${fondoInicialMXN}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);
        const scopedCash = {
          ...draft.cashRegister,
          movements: filterByGym(draft.cashRegister?.movements || [], gymId),
          expenses: filterByGym(draft.cashRegister?.expenses || [], gymId),
        };
        return {
          state: draft,
          result: {
            cashRegister: summarizeCashRegister(scopedCash),
          },
        };
      });

      res.json({ ok: true, gym_id: gymId, ...opened });
    })
  );

  router.post(
    '/cash-register/expense',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const body = req.body || {};
      const concepto = typeof body.concepto === 'string' ? body.concepto.trim() : '';
      const montoMXN = Number(body.montoMXN);
      const metodo = String(body.metodo || 'efectivo').toLowerCase();

      if (!concepto) {
        throw new AppError('El concepto del gasto es obligatorio.', 400, 'MISSING_EXPENSE_CONCEPT');
      }
      if (!Number.isFinite(montoMXN) || montoMXN <= 0) {
        throw new AppError('montoMXN debe ser mayor a 0.', 400, 'INVALID_AMOUNT');
      }
      if (!VALID_METHODS.has(metodo)) {
        throw new AppError('metodo inválido.', 400, 'INVALID_PAYMENT_METHOD');
      }

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const result = await store.update((draft) => {
        const nowIso = new Date().toISOString();
        const actor = getActorLabel(req);
        const shiftName = normalizeShiftName(body.turno || draft.cashRegister?.turnoActual);
        const expense = {
          id: `GAS-${Date.now().toString().slice(-6)}`,
          gym_id: gymId,
          fecha: toISODate(),
          hora: nowIso.slice(11, 19),
          concepto,
          metodo,
          montoMXN,
          turno: shiftName,
          trabajadorNombre: typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim() ? req.headers['x-user-name'].trim() : actor,
        };
        draft.cashRegister.expenses.unshift(expense);

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'GASTO_CAJA',
          detalle: `${concepto} — -$${montoMXN} (${metodo})`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            expense,
            cashRegister: summarizeCashRegister(draft.cashRegister),
          },
        };
      });

      const payload = { ok: true, ...result };
      saveIdempotency(req, 201, payload);
      res.status(201).json(payload);
    })
  );

  router.post(
    '/cash-register/close',
    asyncHandler(async (req, res) => {
      const cached = checkIdempotency(req);
      if (cached) return res.status(cached.statusCode).json(cached.payload);

      const preData = await store.read();
      const gymId = resolveGymId(req, preData);

      const closed = await store.update((draft) => {
        const scopedCash = {
          ...draft.cashRegister,
          movements: filterByGym(draft.cashRegister?.movements || [], gymId),
          expenses: filterByGym(draft.cashRegister?.expenses || [], gymId),
        };
        const summary = summarizeCashRegister(scopedCash);
        const nowIso = new Date().toISOString();

        const activeMovements = scopedCash.movements.filter((m) => !m.anulada);
        const expensesList = scopedCash.expenses;
        const detalles = [
          ...activeMovements.map((m) => ({
            id: m.id,
            gym_id: gymId,
            hora: m.hora || nowIso.slice(11, 16),
            origen: m.tipo === 'mostrador' ? 'Mostrador' : 'Membresía',
            concepto: m.concepto,
            metodo: m.metodo
              ? m.metodo.charAt(0).toUpperCase() + m.metodo.slice(1)
              : 'Efectivo',
            montoMXN: m.montoMXN,
            tipo: 'ingreso',
          })),
          ...expensesList.map((e) => ({
            id: e.id,
            gym_id: gymId,
            hora: e.hora || nowIso.slice(11, 16),
            origen: 'Gasto',
            concepto: e.concepto,
            metodo: e.metodo
              ? e.metodo.charAt(0).toUpperCase() + e.metodo.slice(1)
              : 'Efectivo',
            montoMXN: e.montoMXN,
            tipo: 'gasto',
          })),
        ];

        const fechaISO = toISODate();
        const horaCierre = nowIso.slice(11, 16);
        const actor = getActorLabel(req);
        const shiftName = normalizeShiftName(req.body?.turno || draft.cashRegister?.turnoActual);

        const closedCut = {
          id: `COR-${Date.now().toString().slice(-5)}`,
          gym_id: gymId,
          fechaISO,
          fecha: `${fechaISO} · Cierre ${horaCierre} · ${shiftName}`,
          horaCierre,
          turno: shiftName,
          trabajadorNombre: typeof req.headers['x-user-name'] === 'string' && req.headers['x-user-name'].trim() ? req.headers['x-user-name'].trim() : actor,
          openedAt: summary.openedAt,
          closedAt: nowIso,
          membresiasMXN: summary.membresiasMXN,
          mostradorMXN: summary.mostradorMXN,
          gastosMXN: summary.gastosMXN,
          totalNetoMXN: summary.totalNetoMXN,
          porMetodo: summary.porMetodo,
          cantidadMovimientos: detalles.length,
          detalles,
        };

        draft.cashRegister.history.unshift(closedCut);
        draft.cashRegister.currentShiftId = `COR-${Date.now().toString().slice(-4)}`;
        draft.cashRegister.isOpen = false;
        draft.cashRegister.closedAt = nowIso;
        draft.cashRegister.movements = (draft.cashRegister.movements || []).filter(
          (m) => (m.gym_id || gymId) !== gymId
        );
        draft.cashRegister.expenses = (draft.cashRegister.expenses || []).filter(
          (e) => (e.gym_id || gymId) !== gymId
        );

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: nowIso,
          accion: 'CIERRE_CORTE',
          detalle: `Corte ${closedCut.id} cerrado · Neto $${closedCut.totalNetoMXN}`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            closedCut,
            newShift: summarizeCashRegister(draft.cashRegister),
          },
        };
      });

      const payload = { ok: true, ...closed };
      saveIdempotency(req, 200, payload);
      res.json(payload);
    })
  );

  router.get(
    '/cash-register/history',
    asyncHandler(async (req, res) => {
      const data = await store.read();
      const gymId = resolveGymId(req, data);
      res.json({
        ok: true,
        gym_id: gymId,
        history: filterByGym(data.cashRegister?.history || [], gymId),
      });
    })
  );

  router.patch(
    '/cash-register/history/:id',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: el rol Trabajador no puede alterar cortes cerrados.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const { id } = req.params;
      const body = req.body || {};

      const updated = await store.update((draft) => {
        const history = draft.cashRegister?.history || [];
        const idx = history.findIndex((c) => c.id === id);
        if (idx === -1) {
          throw new AppError(`Corte cerrado no encontrado: ${id}`, 404, 'CUT_NOT_FOUND');
        }
        const next = { ...history[idx] };
        if (typeof body.notaAjuste === 'string') {
          next.notaAjuste = body.notaAjuste.trim();
        }
        if (body.totalNetoMXN !== undefined && Number.isFinite(Number(body.totalNetoMXN))) {
          next.totalNetoMXN = Math.round(Number(body.totalNetoMXN));
        }
        history[idx] = next;
        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'AJUSTE_CORTE_CERRADO',
          detalle: `Corte ${id} ajustado por Admin`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);
        return { state: draft, result: next };
      });

      res.json({ ok: true, cut: updated });
    })
  );

  // ---------------- CANCEL POS SALE & RECOVER STOCK ----------------
  router.post(
    '/pos/sale/:id/cancel',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: solo Admin puede cancelar ventas y recuperar stock.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const { id } = req.params;
      const result = await store.update((draft) => {
        const movements = draft.cashRegister?.movements || [];
        const idx = movements.findIndex((m) => m.id === id);
        if (idx === -1) {
          throw new AppError(`Venta no encontrada en turno abierto: ${id}`, 404, 'SALE_NOT_FOUND');
        }
        const sale = movements[idx];
        if (sale.tipo !== 'mostrador') {
          throw new AppError('Solo se pueden anular ventas de mostrador.', 400, 'INVALID_SALE_TYPE');
        }
        if (sale.anulada) {
          throw new AppError('Esta venta ya fue cancelada previamente.', 400, 'ALREADY_CANCELLED');
        }

        const saleItems = Array.isArray(sale.items) ? sale.items : [];
        const actor = getActorLabel(req);
        for (const item of saleItems) {
          const prod = draft.products.find((p) => p.id === item.productId);
          if (prod) {
            const prevStock = Number(prod.stock) || 0;
            const qty = Math.max(0, Number(item.cantidad ?? item.qty ?? 0));
            prod.stock = prevStock + qty;
            if (prod.categoria === 'scoops') prod.stockScoops = prod.stock;
            pushInventoryMovement(draft, {
              tipo: 'Recuperación de stock',
              productId: prod.id,
              productoNombre: prod.nombre,
              cantidad: qty,
              stockAnterior: prevStock,
              stockNuevo: prod.stock,
              usuario: actor,
              referenciaId: sale.id,
              detalle: `Venta anulada ${sale.id} (+${qty} devueltas a stock)`,
            });
          }
        }

        movements[idx] = {
          ...sale,
          anulada: true,
          anuladaAt: new Date().toISOString(),
        };

        draft.bitacora.unshift({
          id: `BIT-${Date.now().toString().slice(-6)}`,
          timestamp: new Date().toISOString(),
          accion: 'ANULACION_VENTA',
          detalle: `Venta anulada ${sale.id} (-$${sale.montoMXN}) · Stock recuperado`,
        });
        draft.bitacora = draft.bitacora.slice(0, 100);

        return {
          state: draft,
          result: {
            cancelledSale: movements[idx],
            cashRegister: summarizeCashRegister(draft.cashRegister),
            inventoryMovements: draft.inventoryMovements || [],
          },
        };
      });

      res.json({ ok: true, ...result });
    })
  );

  // ---------------- INVENTORY MOVEMENTS LOG ----------------
  router.get(
    '/inventory/movements',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: el rol Trabajador no tiene acceso a bitácoras financieras/inventario.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const data = await store.read();
      const tipo = req.query.tipo ? String(req.query.tipo) : '';
      let list = data.inventoryMovements || [];
      if (tipo) {
        list = list.filter((m) => m.tipo === tipo);
      }

      res.json({
        ok: true,
        total: list.length,
        movements: list,
      });
    })
  );

  // ---------------- PHYSICAL CLOSING COUNT ----------------
  router.post(
    '/pos/physical-count',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: solo Admin puede registrar conteo de cierre.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const body = req.body || {};
      const counts = Array.isArray(body.counts) ? body.counts : [];
      if (counts.length === 0) {
        throw new AppError('Envía al menos un producto en counts.', 400, 'EMPTY_COUNT');
      }

      const result = await store.update((draft) => {
        const actor = getActorLabel(req);
        const nowIso = new Date().toISOString();
        const today = toISODate();
        const hora = nowIso.slice(11, 19);

        const soldItems = [];
        let totalUnitsMissing = 0;
        let totalMXN = 0;

        for (const entry of counts) {
          const productId = entry?.productId;
          const physicalQty = Number(entry?.cantidadFisica);
          if (!productId || !Number.isFinite(physicalQty) || physicalQty < 0) {
            throw new AppError('Cada conteo requiere productId y cantidadFisica >= 0.', 400, 'INVALID_COUNT');
          }
          const prod = draft.products.find((p) => p.id === productId);
          if (!prod) {
            throw new AppError(`Producto no encontrado: ${productId}`, 404, 'PRODUCT_NOT_FOUND');
          }

          const expected = Number(
            prod.categoria === 'scoops' && prod.stockScoops !== undefined ? prod.stockScoops : prod.stock
          ) || 0;
          const cleanPhysical = Math.round(physicalQty);

          if (cleanPhysical > expected) {
            throw new AppError(
              `En ${prod.nombre}, la cantidad física (${cleanPhysical}) supera al stock esperado (${expected}). Usa Entradas para sumar stock.`,
              400,
              'PHYSICAL_EXCEEDS_EXPECTED'
            );
          }

          const diff = expected - cleanPhysical;
          if (diff === 0) continue;

          prod.stock = cleanPhysical;
          if (prod.categoria === 'scoops') prod.stockScoops = cleanPhysical;

          const subtotalMXN = diff * prod.precioMXN;
          totalUnitsMissing += diff;
          totalMXN += subtotalMXN;
          soldItems.push({
            productId: prod.id,
            nombre: prod.nombre,
            categoria: prod.categoria,
            cantidad: diff,
            precioUnitarioMXN: prod.precioMXN,
            subtotalMXN,
            stockAnterior: expected,
            stockNuevo: cleanPhysical,
          });
        }

        let sale = null;
        if (soldItems.length > 0 && totalMXN > 0) {
          const summary = soldItems.map((i) => `${i.cantidad}× ${i.nombre}`).join(', ');
          sale = {
            id: `MOV-${Date.now().toString().slice(-6)}`,
            fecha: today,
            hora,
            tipo: 'mostrador',
            concepto: `Venta por conteo de cierre — ${summary}`,
            metodo: 'efectivo',
            montoMXN: totalMXN,
            items: soldItems,
            anulada: false,
            origenEspecial: 'conteo_cierre',
          };
          draft.cashRegister.movements.unshift(sale);

          for (const item of soldItems) {
            pushInventoryMovement(draft, {
              tipo: 'Venta por conteo de cierre',
              productId: item.productId,
              productoNombre: item.nombre,
              cantidad: -item.cantidad,
              stockAnterior: item.stockAnterior,
              stockNuevo: item.stockNuevo,
              usuario: actor,
              referenciaId: sale.id,
              detalle: `Cuadre físico al cierre (+$${item.subtotalMXN} efectivo)`,
            });
          }

          draft.bitacora.unshift({
            id: `BIT-${Date.now().toString().slice(-6)}`,
            timestamp: nowIso,
            accion: 'CONTEO_CIERRE',
            detalle: `Conteo físico: ${summary} (+$${totalMXN} efectivo a caja)`,
          });
          draft.bitacora = draft.bitacora.slice(0, 100);
        }

        return {
          state: draft,
          result: {
            countChanged: soldItems.length > 0,
            totalUnitsMissing,
            totalMXN,
            sale,
            cashRegister: summarizeCashRegister(draft.cashRegister),
            products: draft.products,
            inventoryMovements: draft.inventoryMovements || [],
          },
        };
      });

      res.json({ ok: true, ...result });
    })
  );

  // ---------------- DAILY SALES HISTORY (PRODUCTS + GUIDES/VISITS) ----------------
  router.get(
    '/pos/daily-history',
    asyncHandler(async (req, res) => {
      const roleHeader = String(req.headers['x-user-role'] || 'Admin').toLowerCase();
      if (roleHeader !== 'admin') {
        throw new AppError(
          'Permiso denegado: el rol Trabajador no tiene acceso al historial de ventas.',
          403,
          'FORBIDDEN_ROLE'
        );
      }

      const data = await store.read();
      const today = toISODate();
      const byDay = new Map();

      const ensureDay = (dateStr, isOpen = false) => {
        if (!byDay.has(dateStr)) {
          byDay.set(dateStr, {
            fechaISO: dateStr,
            isOpen,
            productosMap: new Map(),
            productosTotalMXN: 0,
            passesItems: [],
            passesCount: 0,
            passesTotalMXN: 0,
            detalles: [],
          });
        }
        return byDay.get(dateStr);
      };

      const ingestItemSummary = (dayBucket, concept, qtyList) => {
        if (Array.isArray(qtyList) && qtyList.length > 0) {
          qtyList.forEach((it) => {
            const name = it.nombre || 'Producto';
            const q = Number(it.cantidad ?? it.qty ?? 1) || 1;
            dayBucket.productosMap.set(name, (dayBucket.productosMap.get(name) || 0) + q);
          });
          return;
        }
        const cleaned = String(concept || '').replace(/^Venta por conteo de cierre\s*—\s*/i, '');
        cleaned.split(',').forEach((part) => {
          const m = part.trim().match(/^(\d+)\s*[×x]\s*(.+)$/i);
          if (m) {
            const q = Number(m[1]) || 1;
            const name = m[2].trim();
            dayBucket.productosMap.set(name, (dayBucket.productosMap.get(name) || 0) + q);
          } else if (part.trim()) {
            dayBucket.productosMap.set(part.trim(), (dayBucket.productosMap.get(part.trim()) || 0) + 1);
          }
        });
      };

      for (const m of data.cashRegister?.movements || []) {
        if (m.anulada) continue;
        const bucket = ensureDay(m.fecha || today, true);
        if (m.tipo === 'mostrador') {
          bucket.productosTotalMXN += Number(m.montoMXN) || 0;
          ingestItemSummary(bucket, m.concepto, m.items);
          bucket.detalles.push(m);
        } else if (/visita|gu[ií]a|pase/i.test(m.concepto || '')) {
          bucket.passesCount += 1;
          bucket.passesTotalMXN += Number(m.montoMXN) || 0;
          bucket.passesItems.push(m);
          bucket.detalles.push(m);
        }
      }

      for (const cut of data.cashRegister?.history || []) {
        const dateStr = cut.fechaISO || String(cut.fecha || '').slice(0, 10);
        if (!dateStr) continue;
        const bucket = ensureDay(dateStr, false);
        for (const d of cut.detalles || []) {
          if (d.tipo === 'gasto' || d.anulada) continue;
          if (d.origen === 'Mostrador') {
            bucket.productosTotalMXN += Number(d.montoMXN) || 0;
            ingestItemSummary(bucket, d.concepto);
            bucket.detalles.push(d);
          } else if (/visita|gu[ií]a|pase/i.test(d.concepto || '')) {
            bucket.passesCount += 1;
            bucket.passesTotalMXN += Number(d.montoMXN) || 0;
            bucket.passesItems.push(d);
            bucket.detalles.push(d);
          }
        }
      }

      const days = [...byDay.values()]
        .filter((d) => d.productosTotalMXN > 0 || d.passesTotalMXN > 0 || d.detalles.length > 0)
        .sort((a, b) => b.fechaISO.localeCompare(a.fechaISO))
        .map((d) => ({
          fechaISO: d.fechaISO,
          isOpen: d.isOpen,
          productosResumen: [...d.productosMap.entries()]
            .map(([name, qty]) => `${qty}× ${name}`)
            .join(', '),
          productosTotalMXN: d.productosTotalMXN,
          passesCount: d.passesCount,
          passesTotalMXN: d.passesTotalMXN,
          detalles: d.detalles,
        }));

      res.json({ ok: true, days });
    })
  );

  return router;
}

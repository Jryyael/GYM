# GymFlow OS

Sistema integral en blanco y negro diseñado para la operación diaria en recepción de gimnasios, bajo un **Plan Único Integral** (sin módulos separados por planes).

## Secciones Principales

1. **Caja y Socios (`src/pages/CashAndMembersPage.jsx`) — Pantalla de inicio**:
   - Búsqueda rápida de socios, estados (`Al día`, `Por vencer`, `Vencida`), alta rápida y cobro de mensualidad, semana o visita (`Efectivo`, `Transferencia`, `Tarjeta`).
   - Corte de caja en vivo: desglose de membresías + mostrador − gastos/retiros, desglose por método de pago y cierre de turno con historial guardado.
2. **Mostrador e Inventario (`src/pages/CounterPOSPage.jsx`)**:
   - Venta rápida en 2–3 toques para **Bebidas** (agua, electrolitos, C4), **Suplementos / Scoops** (pre-entreno, proteína, creatina) y **Ropa / Accesorios** (categoría opcional activable/ocultable).
   - Descuento automático de stock, alerta de stock bajo y alta/edición rápida de productos.
3. **Torniquete y Biométrico (`src/pages/TurnstilePage.jsx`)**:
   - Validación de huella, QR o credencial contra vigencia real, regla de gracia configurable, apertura simulada (3s), aforo en vivo y bitácora reciente, más guía técnica Wiegand/Relay/TCP-IP.
4. **Rutinas Anti-Saturación (`src/pages/RoutinesPage.jsx`)**:
   - Generador adaptado al catálogo de máquinas del gimnasio y ocupación en piso, con botón **"Máquina ocupada"** para cambiar a alternativas disponibles.

## Comandos

```bash
npm install
npm run dev
npm run build
```

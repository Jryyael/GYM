# GymFlow OS — Backend API

Backend en Node.js + Express con persistencia atómica en JSON (`src/db/store.js`), validación centralizada, soporte de idempotencia (`Idempotency-Key` / `requestId`) y rutas modulares para operación de gimnasio.

## Instalación y arranque

```bash
cd server
npm install
cp .env.example .env
npm run dev     # desarrollo con node --watch
# o
npm start       # producción
```

Por defecto corre en `http://localhost:4000`.

## Endpoints principales

### 1. Configuración y Torniquete
- `GET /api/gym` — Configuración actual (`nombreGym`, `whatsappNumero`, `modoEnvioWhatsapp`, `modoSalida`, `colorTema`, `logoUrl`, `capacidadMaxima`).
- `PATCH /api/gym` — Actualiza configuración del gimnasio.
- `POST /api/torniquete/abrir` — Dispara apertura manual o automática (ventana de 5s por defecto).

### 2. Miembros, Mensualidades y Calendario
- `GET /api/members?order=urgencia&estado=por_vencer&search=` — Lista enriquecida con `diasRestantes`, `estadoVencimiento`, `diasVencido`, `nuncaRenovo` y `llevaRatoSinRenovar`.
- `GET /api/members/calendar?month=YYYY-MM` — Resumen diario del mes (vencimientos, renovaciones y cobros).
- `GET /api/members/calendar/:date` — Detalle de un día `YYYY-MM-DD`.
- `POST /api/members` / `PATCH /api/members/:id` — Alta y edición de socio.
- `POST /api/members/:id/renovar` — Cobra `mensualidad`, `semana` o `visita`, extiende vigencia y suma a la caja actual.

### 3. Acceso Biométrico y Aforo
- `GET /api/access/status` — `enGymAhora`, `totalMiembros`, `modoSalida` y últimos accesos.
- `POST /api/access/checkin` — Valida `{ memberId }` o `{ huellaId }`, abre torniquete, genera rutina anti-saturación, construye mensaje + `waLink` y ejecuta el hook `sendWhatsAppAuto()`.
- `POST /api/access/checkout` — Registra salida según `modoSalida` (`"boton"` o `"huella"`).

### 4. Mostrador, Productos y Corte de Caja
- `GET /api/products`, `POST /api/products`, `PATCH /api/products/:id` — Bebidas, suplementos, scoops (con `stockScoops`) y ropa opcional (`activo`).
- `POST /api/pos/sale` — Venta rápida con validación y descuento de stock + registro en caja.
- `GET /api/cash-register/current` — Estado del turno actual.
- `POST /api/cash-register/expense` — Registra gasto/retiro.
- `POST /api/cash-register/close` / `GET /api/cash-register/history` — Cierre de corte e historial.

### 5. Rutinas Anti-Saturación
- `GET /api/machines`, `POST /api/machines`, `PATCH /api/machines/:id` — Inventario de máquinas y ocupación estimada.
- `POST /api/routines/generate` — Rutina reordenada por menor saturación según franja horaria.
- `POST /api/routines/swap` — Sustitución usando únicamente máquinas activas del gimnasio.

## Pruebas rápidas con curl

```bash
curl http://localhost:4000/api/health
curl "http://localhost:4000/api/members?order=urgencia"
curl -X POST http://localhost:4000/api/access/checkin -H "Content-Type: application/json" -d "{\"memberId\":\"SOC-101\"}"
curl -X POST http://localhost:4000/api/pos/sale -H "Content-Type: application/json" -d "{\"items\":[{\"productId\":\"PRD-03\",\"cantidad\":1}],\"metodo\":\"efectivo\"}"
curl http://localhost:4000/api/cash-register/current
```

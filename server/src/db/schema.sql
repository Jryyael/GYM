-- ============================================================================
-- GymFlow OS — PostgreSQL / Supabase Multi-Tenant SaaS Schema (gym_id isolated)
-- ============================================================================

CREATE TABLE IF NOT EXISTS gyms (
  gym_id TEXT PRIMARY KEY,
  nombre_gym TEXT NOT NULL,
  whatsapp_numero TEXT DEFAULT '',
  plan_saas TEXT DEFAULT 'pro',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usuarios_admin (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('Admin', 'Coach', 'Trabajador')),
  pin TEXT NOT NULL,
  permisos_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS socios (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  telefono TEXT DEFAULT '',
  pin_portal TEXT NOT NULL DEFAULT '1234',
  foto_url TEXT DEFAULT '',
  huella_id TEXT DEFAULT '',
  huella_template TEXT DEFAULT '',
  huella_fp_hash TEXT DEFAULT '',
  sexo TEXT NOT NULL DEFAULT 'hombre' CHECK (sexo IN ('hombre', 'mujer')),
  objetivo TEXT NOT NULL DEFAULT 'Hipertrofia',
  nivel TEXT NOT NULL DEFAULT 'intermedio',
  dias_por_semana INTEGER NOT NULL DEFAULT 5,
  coach_asignado TEXT DEFAULT '',
  en_piso BOOLEAN NOT NULL DEFAULT FALSE,
  ultima_visita_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS membresias (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  socio_id TEXT NOT NULL,
  tarifa_habitual TEXT NOT NULL DEFAULT 'mensualidad',
  monto_habitual_mxn NUMERIC(10, 2) NOT NULL DEFAULT 750,
  fecha_inicio_gym DATE NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  ultimo_pago_fecha DATE,
  renovaciones_totales INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id),
  FOREIGN KEY (gym_id, socio_id) REFERENCES socios(gym_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pagos (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  socio_id TEXT,
  tipo TEXT NOT NULL,
  concepto TEXT NOT NULL,
  metodo TEXT NOT NULL CHECK (metodo IN ('efectivo', 'transferencia', 'tarjeta')),
  monto_mxn NUMERIC(10, 2) NOT NULL,
  origen TEXT DEFAULT 'Caja',
  items_json JSONB DEFAULT '[]'::jsonb,
  anulada BOOLEAN NOT NULL DEFAULT FALSE,
  fecha DATE NOT NULL,
  hora TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS cortes_caja (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  fecha_iso DATE NOT NULL,
  apertura_at TIMESTAMPTZ NOT NULL,
  cierre_at TIMESTAMPTZ NOT NULL,
  membresias_mxn NUMERIC(10, 2) NOT NULL DEFAULT 0,
  mostrador_mxn NUMERIC(10, 2) NOT NULL DEFAULT 0,
  gastos_mxn NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_bruto_mxn NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_neto_mxn NUMERIC(10, 2) NOT NULL DEFAULT 0,
  detalles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  nota_ajuste TEXT DEFAULT '',
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS rutinas (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  socio_id TEXT,
  titulo TEXT NOT NULL,
  day_key TEXT,
  coach_nombre TEXT NOT NULL,
  bloques_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS accesos (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  socio_id TEXT,
  socio_nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('checkin', 'checkout')),
  metodo TEXT NOT NULL,
  permitido BOOLEAN NOT NULL,
  motivo TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS avisos_pago (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  socio_id TEXT NOT NULL,
  socio_nombre TEXT NOT NULL,
  telefono TEXT DEFAULT '',
  cuando_paga TEXT NOT NULL,
  hora_llegada TEXT NOT NULL,
  metodo_pago TEXT NOT NULL CHECK (metodo_pago IN ('Efectivo', 'Transferencia')),
  tarifa TEXT NOT NULL DEFAULT 'Mensualidad',
  monto_estimado_mxn NUMERIC(10, 2) NOT NULL DEFAULT 750,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmado', 'cancelado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  confirmed_by TEXT DEFAULT '',
  PRIMARY KEY (gym_id, id)
);

CREATE TABLE IF NOT EXISTS sync_operations (
  operation_id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES gyms(gym_id) ON DELETE CASCADE,
  op_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, operation_id)
);

-- Tenant isolation indexes
CREATE INDEX IF NOT EXISTS idx_socios_gym ON socios(gym_id);
CREATE INDEX IF NOT EXISTS idx_socios_whatsapp ON socios(gym_id, telefono);
CREATE INDEX IF NOT EXISTS idx_membresias_gym ON membresias(gym_id, socio_id);
CREATE INDEX IF NOT EXISTS idx_pagos_gym_fecha ON pagos(gym_id, fecha);
CREATE INDEX IF NOT EXISTS idx_cortes_gym ON cortes_caja(gym_id, fecha_iso);
CREATE INDEX IF NOT EXISTS idx_rutinas_gym ON rutinas(gym_id, socio_id);
CREATE INDEX IF NOT EXISTS idx_accesos_gym ON accesos(gym_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_avisos_pago_gym ON avisos_pago(gym_id, estado);

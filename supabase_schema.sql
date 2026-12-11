-- =============================================================================
-- J$O SaaS Multi-Gimnasio — Esquema Completo para Supabase (PostgreSQL)
-- Ejecuta este script en Supabase SQL Editor para habilitar la nube híbrida.
-- Todas las tablas operativas están indexadas estrictamente por `gym_id`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Catálogo Maestro de Gimnasios (Controlado por Admin Supremo en dominio dedicado)
CREATE TABLE IF NOT EXISTS public.gyms (
  gym_id TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  nombre_gym TEXT NOT NULL,
  ciudad TEXT DEFAULT '',
  estado_rep TEXT DEFAULT '',
  dueno_nombre TEXT DEFAULT '',
  telefono TEXT DEFAULT '',
  email TEXT DEFAULT '',
  plan TEXT DEFAULT 'Pro Mensual',
  vigencia_iso DATE,
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'trial' | 'suspended'
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  hardware_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.gyms ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE public.gyms ADD COLUMN IF NOT EXISTS estado_rep TEXT DEFAULT '';
ALTER TABLE public.gyms ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE public.gyms ADD COLUMN IF NOT EXISTS hardware_config JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS idx_gyms_slug_unique ON public.gyms(slug);

-- 1b. Bandeja Global de Reportes y Sugerencias Multi-Tenant
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL,
  gym_name TEXT DEFAULT '',
  route TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'falla', -- 'falla' | 'sugerencia'
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Abierto', -- 'Abierto' | 'En proceso' | 'Resuelto'
  admin_reply TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_gym_id ON public.support_tickets(gym_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets(status);

-- 2. Bandeja de Solicitudes de Alta de Gimnasios
CREATE TABLE IF NOT EXISTS public.gym_requests (
  id TEXT PRIMARY KEY,
  nombre_gym TEXT NOT NULL,
  ciudad TEXT DEFAULT '',
  dueno_nombre TEXT NOT NULL,
  telefono TEXT DEFAULT '',
  email TEXT DEFAULT '',
  plan TEXT DEFAULT 'Pro Mensual',
  estado TEXT NOT NULL DEFAULT 'pendiente', -- 'pendiente' | 'aprobada' | 'rechazada'
  gym_id_asignado TEXT REFERENCES public.gyms(gym_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Configuración Personalizada por Gimnasio
CREATE TABLE IF NOT EXISTS public.gym_settings (
  gym_id TEXT PRIMARY KEY REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre_gym TEXT NOT NULL,
  logo_url TEXT DEFAULT '',
  whatsapp_numero TEXT DEFAULT '',
  capacidad_maxima INTEGER NOT NULL DEFAULT 120,
  colores_por_zona JSONB NOT NULL DEFAULT '{}'::jsonb,
  monitor2_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  precios_planes JSONB NOT NULL DEFAULT '{"Mensualidad":750,"Semana":260,"Visita":90}'::jsonb,
  horario_operacion JSONB NOT NULL DEFAULT '{"apertura":"06:00","cierre":"22:00"}'::jsonb,
  dias_apertura JSONB NOT NULL DEFAULT '{}'::jsonb,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Socios por Gimnasio
CREATE TABLE IF NOT EXISTS public.members (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  telefono TEXT DEFAULT '',
  pin_portal TEXT DEFAULT '1234',
  huella_id TEXT DEFAULT '',
  tarifa_habitual TEXT DEFAULT 'Mensualidad',
  monto_habitual_mxn NUMERIC(10,2) DEFAULT 750,
  fecha_inicio_gym DATE,
  fecha_vencimiento DATE,
  en_piso BOOLEAN NOT NULL DEFAULT FALSE,
  objetivo TEXT DEFAULT '',
  estatura_cm INTEGER,
  fingerprint_id TEXT DEFAULT '',
  fingerprint_template TEXT DEFAULT '',
  fingerprint_template_alt TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  champion_seasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS fingerprint_id TEXT DEFAULT '';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS fingerprint_template TEXT DEFAULT '';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS fingerprint_template_alt TEXT DEFAULT '';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT '';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS name TEXT DEFAULT '';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS last_workout_completed_at TIMESTAMPTZ;
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS champion_seasons JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_members_gym_id ON public.members(gym_id);
CREATE INDEX IF NOT EXISTS idx_members_gym_vencimiento ON public.members(gym_id, fecha_vencimiento);

-- 4B. Huellas múltiples por Socio (1:N RAM + dedo alternativo)
CREATE TABLE IF NOT EXISTS public.member_fingerprints (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  member_id TEXT NOT NULL,
  fingerprint_id TEXT DEFAULT '',
  fingerprint_template TEXT NOT NULL,
  finger_label TEXT DEFAULT 'Principal',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_member_fingerprints_gym_member ON public.member_fingerprints(gym_id, member_id);

-- 4C. Ruleta de Racha en Vivo (Actual + Siguiente en Cola)
CREATE TABLE IF NOT EXISTS public.streak_roulettes (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  title TEXT NOT NULL DEFAULT 'Pase de Temporada Black Horse',
  season_label TEXT DEFAULT 'T01',
  prize_name TEXT NOT NULL,
  prize_description TEXT DEFAULT '',
  prize_image_url TEXT DEFAULT '',
  schedule_frequency TEXT DEFAULT 'quarterly',
  min_streak_days INTEGER NOT NULL DEFAULT 1,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'programada', -- activa | programada | girando | finalizada
  winner_id TEXT DEFAULT '',
  winner_name TEXT DEFAULT '',
  winner_folio TEXT DEFAULT '',
  winner_index INTEGER DEFAULT 0,
  rank1_winner_id TEXT DEFAULT '',
  rank1_winner_name TEXT DEFAULT '',
  spin_started_at TIMESTAMPTZ,
  participants JSONB NOT NULL DEFAULT '[]'::jsonb,
  prize_delivered BOOLEAN NOT NULL DEFAULT FALSE,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.streak_roulettes ADD COLUMN IF NOT EXISTS prize_image_url TEXT DEFAULT '';
ALTER TABLE public.streak_roulettes ADD COLUMN IF NOT EXISTS schedule_frequency TEXT DEFAULT 'quarterly';
ALTER TABLE public.streak_roulettes ADD COLUMN IF NOT EXISTS season_label TEXT DEFAULT 'T01';
ALTER TABLE public.streak_roulettes ADD COLUMN IF NOT EXISTS rank1_winner_id TEXT DEFAULT '';
ALTER TABLE public.streak_roulettes ADD COLUMN IF NOT EXISTS rank1_winner_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_streak_roulettes_gym_status ON public.streak_roulettes(gym_id, status, scheduled_at);

-- 5. Personal / Operadores por Gimnasio
CREATE TABLE IF NOT EXISTS public.staff (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL DEFAULT 'Recepcionista',
  telefono TEXT DEFAULT '',
  email TEXT DEFAULT '',
  pin TEXT DEFAULT '2020',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  permisos JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_staff_gym_id ON public.staff(gym_id);

-- 6. Inventario / Productos por Gimnasio
CREATE TABLE IF NOT EXISTS public.inventory (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  categoria TEXT DEFAULT 'General',
  barcode TEXT DEFAULT '',
  sku TEXT DEFAULT '',
  precio_mxn NUMERIC(10,2) NOT NULL DEFAULT 0,
  costo_mxn NUMERIC(10,2) DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  stock_minimo INTEGER NOT NULL DEFAULT 5,
  unidad TEXT DEFAULT 'pieza',
  imagen_url TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
ALTER TABLE public.inventory ADD COLUMN IF NOT EXISTS barcode TEXT DEFAULT '';
ALTER TABLE public.inventory ADD COLUMN IF NOT EXISTS sku TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_inventory_gym_id ON public.inventory(gym_id);

CREATE TABLE IF NOT EXISTS public.products (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  categoria TEXT DEFAULT 'General',
  barcode TEXT DEFAULT '',
  sku TEXT DEFAULT '',
  precio_mxn NUMERIC(10,2) NOT NULL DEFAULT 0,
  costo_mxn NUMERIC(10,2) DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  stock_minimo INTEGER NOT NULL DEFAULT 5,
  unidad TEXT DEFAULT 'pieza',
  imagen_url TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode TEXT DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sku TEXT DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_products_gym_id ON public.products(gym_id);

-- 7. Movimientos de Caja (Ingresos y Egresos) por Gimnasio
CREATE TABLE IF NOT EXISTS public.movements (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  tipo TEXT NOT NULL, -- 'ingreso' | 'gasto'
  origen TEXT DEFAULT 'Mostrador',
  concepto TEXT NOT NULL,
  metodo TEXT NOT NULL DEFAULT 'Efectivo',
  monto_mxn NUMERIC(10,2) NOT NULL DEFAULT 0,
  turno TEXT DEFAULT 'Matutino',
  operador TEXT DEFAULT '',
  fecha DATE NOT NULL,
  hora TEXT DEFAULT '',
  anulada BOOLEAN NOT NULL DEFAULT FALSE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_movements_gym_fecha ON public.movements(gym_id, fecha);

-- 7B. Gastos Operativos (Estado de Resultados / P&L y Caja Chica)
CREATE TABLE IF NOT EXISTS public.gym_expenses (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  category TEXT NOT NULL DEFAULT 'otros',
  concept TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL DEFAULT 'efectivo_caja',
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  shift TEXT DEFAULT 'Matutino',
  operator_name TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.gym_expenses ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'efectivo_caja';
ALTER TABLE public.gym_expenses ADD COLUMN IF NOT EXISTS shift TEXT DEFAULT 'Matutino';
ALTER TABLE public.gym_expenses ADD COLUMN IF NOT EXISTS operator_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_gym_expenses_gym_date ON public.gym_expenses(gym_id, expense_date DESC);

-- 9c. Catálogo de 102 Ejercicios por Gimnasio (public.gym_exercises)
CREATE TABLE IF NOT EXISTS public.gym_exercises (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  muscle_group TEXT NOT NULL DEFAULT 'Pecho',
  equipment_type TEXT NOT NULL DEFAULT 'Máquina',
  machine_name TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gym_exercises_muscle ON public.gym_exercises(muscle_group, equipment_type, sort_order);

-- 8. Cortes de Caja y Turnos por Gimnasio
CREATE TABLE IF NOT EXISTS public.shifts (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  turno TEXT NOT NULL,
  fecha_iso DATE,
  hora_cierre TEXT DEFAULT '',
  trabajador_nombre TEXT DEFAULT '',
  fondo_inicial_mxn NUMERIC(10,2) DEFAULT 0,
  efectivo_ingresos_mxn NUMERIC(10,2) DEFAULT 0,
  efectivo_egresos_mxn NUMERIC(10,2) DEFAULT 0,
  efectivo_esperado_mxn NUMERIC(10,2) DEFAULT 0,
  efectivo_contado_mxn NUMERIC(10,2),
  diferencia_efectivo_mxn NUMERIC(10,2),
  fondo_siguiente_turno_mxn NUMERIC(10,2) DEFAULT 0,
  efectivo_retirar_mxn NUMERIC(10,2) DEFAULT 0,
  neto_mxn NUMERIC(10,2) DEFAULT 0,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_shifts_gym_fecha ON public.shifts(gym_id, fecha_iso);

-- 9. Máquinas del Gimnasio
CREATE TABLE IF NOT EXISTS public.machines (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  zona TEXT DEFAULT '',
  grupo_muscular TEXT DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'activa',
  unidades_totales INTEGER NOT NULL DEFAULT 1,
  unidades_disponibles INTEGER NOT NULL DEFAULT 1,
  ocupacion_actual INTEGER NOT NULL DEFAULT 0,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_machines_gym_id ON public.machines(gym_id);

-- 9b. Inventario Real de Máquinas por Gimnasio (public.gym_machines)
CREATE TABLE IF NOT EXISTS public.gym_machines (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  category TEXT NOT NULL DEFAULT 'Torso, espalda y abdomen',
  name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  notes TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gym_machines_sort ON public.gym_machines(sort_order ASC);

-- 10. Rutinas y Plantillas por Gimnasio / Socio
CREATE TABLE IF NOT EXISTS public.routines (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  member_id TEXT,
  nombre TEXT NOT NULL,
  sexo TEXT DEFAULT 'hombre',
  objetivo TEXT DEFAULT '',
  nivel TEXT DEFAULT 'Intermedio',
  dias_semana JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_routines_gym_id ON public.routines(gym_id);

-- 10b. Rutinas Guiadas y Generales por Gimnasio / Socio (public.member_routines)
CREATE TABLE IF NOT EXISTS public.member_routines (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  member_id TEXT,
  is_general BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_by_name TEXT NOT NULL DEFAULT 'Admin',
  assigned_by_role TEXT NOT NULL DEFAULT 'Coach',
  title TEXT NOT NULL DEFAULT 'Rutina',
  days JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_member_routines_lookup ON public.member_routines(gym_id, is_general, member_id, updated_at DESC);

-- 11. Bitácora de Accesos y Torniquete por Gimnasio
CREATE TABLE IF NOT EXISTS public.access_logs (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  member_id TEXT,
  member_nombre TEXT DEFAULT '',
  tipo TEXT DEFAULT 'entrada',
  metodo TEXT DEFAULT 'Huella',
  permitido BOOLEAN NOT NULL DEFAULT TRUE,
  motivo TEXT DEFAULT '',
  fecha DATE,
  hora TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_access_logs_gym_fecha ON public.access_logs(gym_id, fecha);

-- 11b. Registro de Check-ins en Tiempo Real (espejo cloud-first)
CREATE TABLE IF NOT EXISTS public.checkins (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  member_id TEXT,
  member_nombre TEXT DEFAULT '',
  metodo TEXT DEFAULT 'Huella',
  permitido BOOLEAN NOT NULL DEFAULT TRUE,
  motivo TEXT DEFAULT '',
  fecha DATE,
  hora TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_checkins_gym_fecha ON public.checkins(gym_id, fecha);

-- 11c. Avisos y Comunicados de Comunidad (/mi-gym)
CREATE TABLE IF NOT EXISTS public.announcements (
  id TEXT NOT NULL,
  gym_id TEXT NOT NULL REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  titulo TEXT NOT NULL DEFAULT '',
  mensaje TEXT NOT NULL DEFAULT '',
  tipo TEXT DEFAULT 'info',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (gym_id, id)
);
CREATE INDEX IF NOT EXISTS idx_announcements_gym_id ON public.announcements(gym_id);

ALTER TABLE public.machines ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- 11d. Catálogo de Coaches por Gimnasio (/coach y /admin)
CREATE TABLE IF NOT EXISTS public.coaches (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  pin TEXT NOT NULL DEFAULT '1234',
  specialty TEXT DEFAULT 'General',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_coaches_gym_active ON public.coaches(gym_id, is_active);

-- 11e. Bandeja de Solicitudes al Coach (ej. Frecuencia 2 / Cambio de rutina)
CREATE TABLE IF NOT EXISTS public.coach_requests (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL DEFAULT 'default',
  member_id TEXT NOT NULL,
  member_name TEXT NOT NULL DEFAULT '',
  member_phone TEXT DEFAULT '',
  coach_id TEXT DEFAULT '',
  coach_name TEXT DEFAULT '',
  request_type TEXT NOT NULL DEFAULT 'Frecuencia 2',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pendiente',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.coach_requests ADD COLUMN IF NOT EXISTS coach_id TEXT DEFAULT '';
ALTER TABLE public.coach_requests ADD COLUMN IF NOT EXISTS coach_name TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_coach_requests_gym_status ON public.coach_requests(gym_id, status, created_at DESC);

-- 12. Snapshot Completo para Sincronización Híbrida Instantánea
CREATE TABLE IF NOT EXISTS public.gym_snapshots (
  gym_id TEXT PRIMARY KEY REFERENCES public.gyms(gym_id) ON DELETE CASCADE,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Semilla inicial de gimnasio maestro y socios activos (/mi-gym)
INSERT INTO public.gyms (gym_id, slug, nombre_gym, ciudad, estado_rep, dueno_nombre, telefono, email, plan, status, activo, suspended)
VALUES
  ('gym-centro-01', 'jso-centro', 'J$O Centro', 'Tehuantepec', 'Oaxaca', 'Jeremy', '9711000001', 'admin@gymflow.mx', 'Master', 'active', TRUE, FALSE),
  ('default', 'default', 'J$O Sede Principal', 'Tehuantepec', 'Oaxaca', 'Jeremy', '9711000001', 'admin@gymflow.mx', 'Master', 'active', TRUE, FALSE)
ON CONFLICT (gym_id) DO UPDATE SET
  slug = COALESCE(public.gyms.slug, EXCLUDED.slug),
  status = COALESCE(public.gyms.status, 'active');

INSERT INTO public.gym_settings (gym_id, nombre_gym, capacidad_maxima)
VALUES
  ('gym-centro-01', 'J$O Centro', 120),
  ('default', 'J$O Sede Principal', 120)
ON CONFLICT (gym_id) DO NOTHING;

INSERT INTO public.members (
  id, gym_id, nombre, telefono, pin_portal, huella_id, tarifa_habitual,
  monto_habitual_mxn, fecha_inicio_gym, fecha_vencimiento, en_piso, objetivo, payload
)
VALUES
  (
    'SOC-111',
    'gym-centro-01',
    'Osvaldo Joel',
    '9711160394',
    '0394',
    'FP-111',
    'Mensualidad',
    750,
    CURRENT_DATE - INTERVAL '65 days',
    CURRENT_DATE + INTERVAL '25 days',
    FALSE,
    'Hipertrofia / Push-Pull-Legs',
    jsonb_build_object(
      'id', 'SOC-111',
      'gym_id', 'gym-centro-01',
      'nombre', 'Osvaldo Joel',
      'telefono', '9711160394',
      'pinPortal', '0394',
      'tarifaHabitual', 'Mensualidad',
      'montoHabitualMXN', 750,
      'objetivo', 'Hipertrofia / Push-Pull-Legs',
      'nivel', 'Intermedio',
      'sexo', 'hombre',
      'diasPorSemana', 6,
      'coachAsignado', 'Coach Principal',
      'notasRecomendacion', 'Control excéntrico de 2-3s en compuestos; sube carga cuando completes el rango superior.'
    )
  ),
  (
    'SOC-101',
    'gym-centro-01',
    'Carlos Mendoza',
    '9711204510',
    '4510',
    'FP-101',
    'Trimestral',
    1950,
    CURRENT_DATE - INTERVAL '110 days',
    CURRENT_DATE + INTERVAL '75 days',
    TRUE,
    'Fuerza & Acondicionamiento',
    jsonb_build_object(
      'id', 'SOC-101',
      'gym_id', 'gym-centro-01',
      'nombre', 'Carlos Mendoza',
      'telefono', '9711204510',
      'pinPortal', '4510',
      'tarifaHabitual', 'Trimestral',
      'montoHabitualMXN', 1950,
      'objetivo', 'Fuerza & Acondicionamiento',
      'nivel', 'Intermedio',
      'sexo', 'hombre',
      'diasPorSemana', 5,
      'coachAsignado', 'Coach Principal',
      'notasRecomendacion', 'Prioriza levantamientos compuestos RIR 2 y acondicionamiento metabólico.'
    )
  ),
  (
    'SOC-112',
    'gym-centro-01',
    'Sofía Ramírez',
    '9711348821',
    '8821',
    'FP-112',
    'Mensualidad',
    750,
    CURRENT_DATE - INTERVAL '40 days',
    CURRENT_DATE + INTERVAL '22 days',
    FALSE,
    'Glúteo y Pierna / Full Body',
    jsonb_build_object(
      'id', 'SOC-112',
      'gym_id', 'gym-centro-01',
      'nombre', 'Sofía Ramírez',
      'telefono', '9711348821',
      'pinPortal', '8821',
      'tarifaHabitual', 'Mensualidad',
      'montoHabitualMXN', 750,
      'objetivo', 'Glúteo y Pierna / Full Body',
      'nivel', 'Intermedio',
      'sexo', 'mujer',
      'diasPorSemana', 5,
      'coachAsignado', 'Coach Principal',
      'notasRecomendacion', 'Pausa de 2 seg arriba en Hip Thrust y rango completo en sentadilla búlgara.'
    )
  )
ON CONFLICT (gym_id, id) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  telefono = EXCLUDED.telefono,
  pin_portal = EXCLUDED.pin_portal,
  tarifa_habitual = EXCLUDED.tarifa_habitual,
  monto_habitual_mxn = EXCLUDED.monto_habitual_mxn,
  fecha_vencimiento = EXCLUDED.fecha_vencimiento,
  objetivo = EXCLUDED.objetivo,
  payload = EXCLUDED.payload,
  updated_at = NOW();

-- Permisos de API pública (Supabase publishable / anon y authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Políticas RLS abiertas para cliente web J$O (Multi-tenant aislado por gym_id en app)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'gyms', 'support_tickets', 'gym_requests', 'gym_settings', 'members', 'member_fingerprints', 'streak_roulettes', 'staff',
      'inventory', 'products', 'movements', 'gym_expenses', 'shifts', 'machines', 'gym_machines', 'gym_exercises', 'routines', 'member_routines',
      'access_logs', 'checkins', 'announcements', 'coaches', 'coach_requests', 'gym_snapshots'
    ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "jso_anon_all_%s" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "jso_anon_all_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', tbl, tbl);
  END LOOP;
END $$;

-- Habilitar Realtime en tablas clave (opcional si usas Supabase Realtime)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.gyms, public.support_tickets, public.gym_requests, public.gym_settings, public.members, public.member_fingerprints, public.streak_roulettes, public.movements, public.gym_expenses, public.shifts, public.gym_machines, public.member_routines, public.access_logs, public.checkins, public.announcements, public.coaches, public.coach_requests, public.gym_snapshots';
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';

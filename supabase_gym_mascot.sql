-- ============================================================================
-- SPRINT 4: Mascota Asistente Multi-Gym en `public.gyms`
-- Ejecutar en Supabase SQL Editor. Idempotente y seguro para producción.
-- ============================================================================

ALTER TABLE public.gyms
  ADD COLUMN IF NOT EXISTS mascot_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mascot_name TEXT NOT NULL DEFAULT 'Asistente',
  ADD COLUMN IF NOT EXISTS mascot_avatar_url TEXT NOT NULL DEFAULT '';

NOTIFY pgrst, 'reload schema';

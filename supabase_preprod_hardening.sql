-- ============================================================================
-- BLINDAJE PRE-PRODUCCIÓN: Storage `workout-photos` + Realtime completo
-- Ejecutar en Supabase SQL Editor. Idempotente y seguro para producción.
-- ============================================================================

-- 1. Asegurar bucket público `workout-photos` y políticas RLS para Muro / Entrenos
INSERT INTO storage.buckets (id, name, public)
VALUES ('workout-photos', 'workout-photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "workout_photos_public_read" ON storage.objects;
DROP POLICY IF EXISTS "workout_photos_anon_insert" ON storage.objects;
DROP POLICY IF EXISTS "workout_photos_anon_update" ON storage.objects;

CREATE POLICY "workout_photos_public_read"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'workout-photos');

CREATE POLICY "workout_photos_anon_insert"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'workout-photos');

CREATE POLICY "workout_photos_anon_update"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'workout-photos')
  WITH CHECK (bucket_id = 'workout-photos');

-- 2. Agregar tablas clave faltantes a `supabase_realtime` de forma idempotente
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOR tbl IN
      SELECT unnest(ARRAY[
        'gym_coaches',
        'gym_exercises',
        'shared_routines',
        'workout_sessions'
      ])
    LOOP
      IF to_regclass('public.' || tbl) IS NOT NULL THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION
          WHEN duplicate_object THEN NULL;
          WHEN OTHERS THEN NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

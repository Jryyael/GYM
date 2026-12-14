-- =============================================================================
-- Black Horse / J$O GymFlow OS — Foto de Perfil para Coaches (`photo_url`)
-- =============================================================================

-- 1. Agregar columna nullable `photo_url` en `public.gym_coaches`
ALTER TABLE public.gym_coaches
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

ALTER TABLE public.gym_coaches
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Permisos y políticas RLS en `public.gym_coaches` para sesión actual (`anon` / `authenticated`)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.gym_coaches TO anon, authenticated;

ALTER TABLE public.gym_coaches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "jso_anon_all_gym_coaches" ON public.gym_coaches;
DROP POLICY IF EXISTS "gym_coaches_public_access" ON public.gym_coaches;

CREATE POLICY "jso_anon_all_gym_coaches"
  ON public.gym_coaches
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 3. Asegurar políticas de Storage en `member-photos` para carpeta `coaches/`
INSERT INTO storage.buckets (id, name, public)
VALUES ('member-photos', 'member-photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "member_photos_public_read" ON storage.objects;
DROP POLICY IF EXISTS "member_photos_anon_insert" ON storage.objects;
DROP POLICY IF EXISTS "member_photos_anon_update" ON storage.objects;

CREATE POLICY "member_photos_public_read"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'member-photos');

CREATE POLICY "member_photos_anon_insert"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'member-photos');

CREATE POLICY "member_photos_anon_update"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'member-photos')
  WITH CHECK (bucket_id = 'member-photos');

NOTIFY pgrst, 'reload schema';

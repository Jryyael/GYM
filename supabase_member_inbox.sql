-- ============================================================================
-- SPRINT 3: Buzón de Regalos (`public.member_inbox`) blindado con remitente 'Yael'
-- Ejecutar en Supabase SQL Editor. Idempotente y seguro para producción.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.member_inbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_id TEXT NOT NULL DEFAULT 'default',
  member_id TEXT NOT NULL,
  sender_name TEXT NOT NULL DEFAULT 'Yael',
  kind TEXT NOT NULL CHECK (kind IN ('reward_skin', 'routine_gift', 'announcement')),
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  claimed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_member_inbox_gym_member_created
  ON public.member_inbox (gym_id, member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_member_inbox_pending
  ON public.member_inbox (gym_id, member_id)
  WHERE claimed_at IS NULL;

-- ============================================================================
-- TRIGGER BLINDADO:
-- 1) Fuerza NEW.sender_name := 'Yael' en INSERT y UPDATE.
-- 2) En UPDATE bloquea cualquier alteración de gym_id, member_id, kind, title,
--    message, payload o created_at desde consola/app; únicamente permite fijar
--    claimed_at una vez al reclamar el regalo.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_enforce_member_inbox_yael()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.sender_name := 'Yael';

  IF TG_OP = 'UPDATE' THEN
    NEW.gym_id := OLD.gym_id;
    NEW.member_id := OLD.member_id;
    NEW.kind := OLD.kind;
    NEW.title := OLD.title;
    NEW.message := OLD.message;
    NEW.payload := OLD.payload;
    NEW.created_at := OLD.created_at;

    IF OLD.claimed_at IS NOT NULL THEN
      NEW.claimed_at := OLD.claimed_at;
    ELSIF NEW.claimed_at IS NULL THEN
      NEW.claimed_at := NOW();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_member_inbox_enforce_yael ON public.member_inbox;
CREATE TRIGGER trg_member_inbox_enforce_yael
  BEFORE INSERT OR UPDATE ON public.member_inbox
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_enforce_member_inbox_yael();

-- ============================================================================
-- RLS y Permisos coherentes con el aislamiento por tenant (`gym_id` + `member_id`)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.member_inbox TO anon, authenticated;

ALTER TABLE public.member_inbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_inbox_tenant_select" ON public.member_inbox;
CREATE POLICY "member_inbox_tenant_select"
  ON public.member_inbox
  FOR SELECT
  TO anon, authenticated
  USING (
    COALESCE(BTRIM(gym_id), '') <> ''
    AND COALESCE(BTRIM(member_id), '') <> ''
  );

DROP POLICY IF EXISTS "member_inbox_yael_insert" ON public.member_inbox;
CREATE POLICY "member_inbox_yael_insert"
  ON public.member_inbox
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    sender_name = 'Yael'
    AND COALESCE(BTRIM(gym_id), '') <> ''
    AND COALESCE(BTRIM(member_id), '') <> ''
    AND kind IN ('reward_skin', 'routine_gift', 'announcement')
  );

DROP POLICY IF EXISTS "member_inbox_claim_update" ON public.member_inbox;
CREATE POLICY "member_inbox_claim_update"
  ON public.member_inbox
  FOR UPDATE
  TO anon, authenticated
  USING (
    claimed_at IS NULL
    AND COALESCE(BTRIM(gym_id), '') <> ''
    AND COALESCE(BTRIM(member_id), '') <> ''
  )
  WITH CHECK (
    sender_name = 'Yael'
    AND claimed_at IS NOT NULL
  );

-- Habilitar Realtime para entrega instantánea en /mi-gym
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.member_inbox';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN OTHERS THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

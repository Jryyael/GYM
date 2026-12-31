-- ============================================================================
-- Muro Social: Persistencia segura y anónima de reacciones/likes + Realtime
-- Ejecutar en Supabase SQL Editor. Idempotente y seguro para producción.
-- ============================================================================

-- 1. Asegurar columnas de reacciones en community_posts y community_comments
DO $$
BEGIN
  IF to_regclass('public.community_posts') IS NOT NULL THEN
    ALTER TABLE public.community_posts
      ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb;
  END IF;

  IF to_regclass('public.community_comments') IS NOT NULL THEN
    ALTER TABLE public.community_comments
      ADD COLUMN IF NOT EXISTS likes_by JSONB NOT NULL DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS parent_id TEXT NULL;
  END IF;
END $$;

-- 2. RPC SECURITY DEFINER para alternar reacción anónima en publicaciones (concurrencia segura)
CREATE OR REPLACE FUNCTION public.rpc_toggle_community_post_reaction(
  p_post_id TEXT,
  p_member_id TEXT,
  p_reaction_key TEXT DEFAULT 'heart'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_key TEXT := LOWER(COALESCE(NULLIF(BTRIM(p_reaction_key), ''), 'heart'));
  v_member TEXT := COALESCE(BTRIM(p_member_id), '');
  v_rx JSONB;
  v_by_user JSONB;
  v_prev_entry JSONB;
  v_prev_key TEXT := '';
  v_count INTEGER;
  v_total INTEGER := 0;
  k TEXT;
BEGIN
  IF v_key NOT IN ('heart', 'fire', 'laugh', 'sad') THEN
    v_key := 'heart';
  END IF;
  IF COALESCE(BTRIM(p_post_id), '') = '' OR v_member = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Datos inválidos.');
  END IF;

  SELECT id, reactions, likes_count
  INTO v_row
  FROM public.community_posts
  WHERE id::text = p_post_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Publicación no encontrada.');
  END IF;

  v_rx := COALESCE(v_row.reactions, '{}'::jsonb);
  IF jsonb_typeof(v_rx) <> 'object' THEN
    v_rx := '{}'::jsonb;
  END IF;

  v_by_user := COALESCE(v_rx->'_byUser', '{}'::jsonb);
  IF jsonb_typeof(v_by_user) <> 'object' THEN
    v_by_user := '{}'::jsonb;
  END IF;

  -- Preservar conteo base por si venía de likes_count legacy
  IF NOT (v_rx ? 'heart') AND NOT (v_rx ? 'fire') AND COALESCE(v_row.likes_count, 0) > 0 THEN
    v_rx := jsonb_set(v_rx, '{fire}', to_jsonb(GREATEST(0, v_row.likes_count)));
  END IF;

  IF v_by_user ? v_member THEN
    v_prev_entry := v_by_user->v_member;
    IF jsonb_typeof(v_prev_entry) = 'string' THEN
      v_prev_key := TRIM(BOTH '"' FROM v_prev_entry::text);
    ELSIF jsonb_typeof(v_prev_entry) = 'object' THEN
      v_prev_key := COALESCE(v_prev_entry->>'key', '');
    END IF;
  END IF;

  IF v_prev_key = v_key THEN
    v_count := GREATEST(0, COALESCE(NULLIF(v_rx->>v_key, '')::integer, 0) - 1);
    v_rx := jsonb_set(v_rx, ARRAY[v_key], to_jsonb(v_count));
    v_by_user := v_by_user - v_member;
  ELSE
    IF v_prev_key IN ('heart', 'fire', 'laugh', 'sad') THEN
      v_count := GREATEST(0, COALESCE(NULLIF(v_rx->>v_prev_key, '')::integer, 0) - 1);
      v_rx := jsonb_set(v_rx, ARRAY[v_prev_key], to_jsonb(v_count));
    END IF;
    v_count := GREATEST(0, COALESCE(NULLIF(v_rx->>v_key, '')::integer, 0) + 1);
    v_rx := jsonb_set(v_rx, ARRAY[v_key], to_jsonb(v_count));
    v_by_user := jsonb_set(v_by_user, ARRAY[v_member], jsonb_build_object('key', v_key));
  END IF;

  v_rx := jsonb_set(v_rx, '{_byUser}', v_by_user);

  FOREACH k IN ARRAY ARRAY['heart', 'fire', 'laugh', 'sad', 'muscle', 'clap', 'goat']
  LOOP
    v_total := v_total + GREATEST(0, COALESCE(NULLIF(v_rx->>k, '')::integer, 0));
  END LOOP;

  UPDATE public.community_posts
  SET reactions = v_rx,
      likes_count = v_total
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'reactions', v_rx,
    'likes_count', v_total
  );
END;
$$;

-- 3. RPC SECURITY DEFINER para alternar like anónimo en comentarios
CREATE OR REPLACE FUNCTION public.rpc_toggle_community_comment_like(
  p_comment_id TEXT,
  p_member_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_member TEXT := COALESCE(BTRIM(p_member_id), '');
  v_likes JSONB;
  v_liked BOOLEAN := false;
BEGIN
  IF COALESCE(BTRIM(p_comment_id), '') = '' OR v_member = '' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Datos inválidos.');
  END IF;

  SELECT id, likes_by
  INTO v_row
  FROM public.community_comments
  WHERE id::text = p_comment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'message', 'Comentario no encontrado.');
  END IF;

  v_likes := COALESCE(v_row.likes_by, '{}'::jsonb);
  IF jsonb_typeof(v_likes) <> 'object' THEN
    v_likes := '{}'::jsonb;
  END IF;

  IF v_likes ? v_member THEN
    v_likes := v_likes - v_member;
    v_liked := false;
  ELSE
    v_likes := jsonb_set(v_likes, ARRAY[v_member], jsonb_build_object('at', NOW()));
    v_liked := true;
  END IF;

  UPDATE public.community_comments
  SET likes_by = v_likes
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'likes_by', v_likes,
    'liked', v_liked
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_toggle_community_post_reaction(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_toggle_community_comment_like(TEXT, TEXT) TO anon, authenticated;

-- 4. Políticas RLS y Realtime para community_posts, community_comments y products
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['community_posts', 'community_comments'])
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO anon, authenticated', tbl);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS "jso_anon_all_%s" ON public.%I', tbl, tbl);
      EXECUTE format('CREATE POLICY "jso_anon_all_%s" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', tbl, tbl);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOR tbl IN SELECT unnest(ARRAY['community_posts', 'community_comments', 'products', 'gym_products'])
    LOOP
      IF to_regclass('public.' || tbl) IS NOT NULL THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN duplicate_object THEN
          NULL;
        WHEN OTHERS THEN
          NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

-- Run this as the database owner, NOT as the application role.
-- Usage: psql -v app_role=<app role> -f supabase/fix-rds-grants.sql
--
-- Supabase schema shipped with RLS enabled and zero policies. That locked the
-- anon key there; against a normal Postgres role it blocks ALL writes.

BEGIN;

ALTER TABLE public.users            DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.games            DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.scores           DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_players  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions    DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_ratings     DISABLE ROW LEVEL SECURITY;

-- older leftover table name if present
DO $$ BEGIN
  ALTER TABLE public.sessions DISABLE ROW LEVEL SECURITY;
EXCEPTION WHEN undefined_table THEN NULL; END $$;

GRANT USAGE ON SCHEMA public TO :"app_role";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_role";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_role";
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO :"app_role";

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_role";
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app_role";
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO :"app_role";

INSERT INTO public.platform_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

COMMIT;

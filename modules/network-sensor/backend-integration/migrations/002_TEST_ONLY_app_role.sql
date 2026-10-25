-- TEST-ONLY non-superuser role so FORCE RLS is actually exercised (the
-- bootstrap database owner is a superuser and would bypass RLS entirely).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'insideer_app') THEN
    CREATE ROLE insideer_app LOGIN PASSWORD 'test' NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA insideer_network TO insideer_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA insideer_network TO insideer_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA insideer_network
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO insideer_app;

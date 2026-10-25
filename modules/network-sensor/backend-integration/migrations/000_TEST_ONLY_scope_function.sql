-- TEST-ONLY bootstrap for disposable integration databases: creates the
-- fail-closed scope predicate that production receives from migration 013
-- (enterprise IAM platform). NEVER ship this to a production instance; the
-- production migration chain already defines this function.

CREATE OR REPLACE FUNCTION insideer_scope_matches(row_tenant text, row_organization text, row_environment text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT row_tenant = nullif(current_setting('app.tenant_id', true), '')
     AND row_organization = nullif(current_setting('app.organization_id', true), '')
     AND row_environment = nullif(current_setting('app.environment_id', true), '')
$$;

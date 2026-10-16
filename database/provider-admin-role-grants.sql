-- Dedicated RLS-bound provider identity administration role.
-- Deployment creates insideer_provider_admin LOGIN NOSUPERUSER NOBYPASSRLS before applying this file.
grant connect on database insideer_eye to insideer_provider_admin;
grant usage on schema public to insideer_provider_admin;
revoke all on all tables in schema public from insideer_provider_admin;
grant select, insert, update on table remediation_provider_identities to insideer_provider_admin;
grant select, insert on table remediation_provider_identity_events to insideer_provider_admin;
revoke update, delete on table remediation_provider_identity_events from insideer_provider_admin;

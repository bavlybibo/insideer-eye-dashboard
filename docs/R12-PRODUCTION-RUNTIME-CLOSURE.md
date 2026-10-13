# R12 — Production Runtime Closure

R12 moves production readiness from deployment claims to runtime evidence. The Dashboard exposes `/api/health/live` for process liveness and `/api/health/ready` for PostgreSQL/role/RLS/migration/instance/replica readiness.

## Database credential boundary

`deployment/migration.env` is loaded only by the one-shot migrator and holds the DB-owner `DATABASE_URL`. `deployment/runtime.env` is loaded by the Dashboard and scheduler and must contain only least-privilege runtime/scheduler URLs. Production runtime validation rejects `DATABASE_URL` if it is exposed to the web runtime.

## Runtime evidence

Migration `032_production_runtime_evidence.sql` adds DB-backed runtime instance heartbeats. Readiness verifies that the runtime role is `NOSUPERUSER` and `NOBYPASSRLS`, the connected server is the primary, migration 032 is applied, scoped tables have FORCE RLS and policies, and fresh Dashboard heartbeats are present. `external-ha` also requires `DATABASE_READ_URL` to reach a PostgreSQL standby (`pg_is_in_recovery() = true`), at least two fresh Dashboard instance identities, and an explicit `PLATFORM_HA_REFERENCE` identifying the operator-managed HA topology.

`PLATFORM_INSTANCE_COUNT` remains a connection-pool budgeting input. It is not HA proof.

## OIDC trust

Production OIDC requires HTTPS endpoints on an explicit exact-host allowlist, exact discovery issuer matching, Authorization Code, PKCE S256, an allowed signed ID-token algorithm, issuer/audience/azp/nonce validation, verified email when configured, and server-side `client_secret_basic` or `client_secret_post` authentication. Forwarded host/IP trust additionally requires `TRUST_PROXY_SHARED_SECRET` presented in `x-insideer-proxy-secret`.

## Production gates that require external infrastructure

Source closure alone does not prove a live production deployment. Before calling R12 fully production-closed, run the committed-lockfile `npm ci -> lint -> typecheck -> unit -> verify:quality -> build` path, apply migrations to a real PostgreSQL primary with least-privilege runtime/scheduler roles, complete an OIDC browser callback against the intended IdP, and run Dashboard A + Dashboard B against a primary plus actual standby while observing readiness during reconnect/failover and heartbeat expiry.

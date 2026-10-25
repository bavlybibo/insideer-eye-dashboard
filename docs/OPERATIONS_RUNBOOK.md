# Operations Runbook

## Routine checks

- `/api/health/live`: process liveness only.
- `/api/health/ready`: database role, primary, current schema head, FORCE RLS,
  runtime heartbeat, scheduler heartbeat, recovery backlog, authentication
  authority, and topology evidence.
- Scheduler logs are structured JSON with bounded failure reasons. Do not add
  tokens, credentials, request bodies, or sensitive event content to logs.
- Review backup/restore receipts, audit export status, credential expiry, Agent
  heartbeat age, command queues, and telemetry recovery backlog.

## Readiness response

`ready` permits traffic. `degraded` does not: inspect every `attention` check,
especially scheduler freshness and recovery backlog. `unhealthy` blocks traffic;
restore the failing dependency or roll back the application image without
changing the database until compatibility is confirmed.

## Common incidents

**Scheduler missing:** confirm the scheduler process, token, instance ID,
network path, and runtime release identity. Do not bypass readiness by changing
the expected heartbeat.

**Database unavailable:** stop mutating traffic, preserve logs, check the
operator database service and TLS trust, and avoid repeated migrations. After
recovery, verify schema head, role flags, FORCE RLS, backlog, and scheduler.

**OIDC unavailable:** preserve existing sessions according to policy and use
only a separately provisioned, audited break-glass account. Never enable local
development authentication as an outage shortcut.

**Backlog elevated:** keep ingestion fail-closed semantics, inspect recovery
worker errors and database capacity, and confirm idempotent recovery before
manual intervention.

**Agent reconnect wave:** verify control-plane identity, CA trust, enrollment,
policy authority, queue pressure, and bounded backoff. Do not reset FOX or
re-enroll endpoints unless separately authorized.

## Shutdown and restart

Drain ingress, stop scheduler, allow Dashboard requests to finish, then stop
Dashboard. Preserve PostgreSQL and backup storage. Start in migration,
Dashboard, scheduler, then ingress order. Confirm readiness and structured logs
before resuming traffic.

P0 does not authorize production deployment, destructive recovery, database
promotion, FOX mutation, or A2D5 P1 release work.

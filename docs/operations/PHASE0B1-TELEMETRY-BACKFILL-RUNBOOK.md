# Phase 0B.1 — Telemetry Processing Backfill Runbook

## Purpose

This runbook operates the bounded historical backfill introduced for telemetry processing recovery. It is an operations tool, not part of ordinary request handling. It exists to seed canonical `telemetry_processing_state` and recovery-routing rows for a deliberately bounded tenant/org/environment/time window after the schema-first rollout.

## Database authority model

Use `DATABASE_RUNTIME_URL` with the same ordinary application runtime role intended for customer-scoped access. The role MUST be `NOSUPERUSER` and `NOBYPASSRLS`.

The tool intentionally refuses a superuser or BYPASSRLS role. It establishes `app.tenant_id`, `app.organization_id`, and `app.environment_id` with transaction-local `set_config(..., true)` before it reads or writes FORCE-RLS protected customer tables.

Do not use a migration owner, scheduler routing role, or generic `DATABASE_URL` for this tool. Do not widen runtime grants to make the tool succeed.

## Required inputs

Set all of the following explicitly:

- `DATABASE_RUNTIME_URL`
- `PHASE0B_BACKFILL_TENANT_ID`
- `PHASE0B_BACKFILL_ORGANIZATION_ID`
- `PHASE0B_BACKFILL_ENVIRONMENT_ID`

Optional bounded controls:

- `PHASE0B_BACKFILL_SINCE` — ISO timestamp. Defaults to the tool's documented recent recovery window; set deliberately for the deployment.
- `PHASE0B_BACKFILL_BATCH_SIZE` — bounded rows per transaction.
- `PHASE0B_BACKFILL_MAX_BATCHES` — hard ceiling for one invocation.
- `PHASE0B_BACKFILL_PAUSE_MS` — pause between transactions.
- `PHASE0B_BACKFILL_DRY_RUN=1` — preflight/count only; no inserts.

Never run an unbounded all-tenant/all-history backfill.

## Preflight

1. Confirm migrations 033, 034, and 035 have been applied by the migration/bootstrap role.
2. Confirm the ordinary runtime role is `NOSUPERUSER` and `NOBYPASSRLS`.
3. Confirm the tenant/org/environment IDs are the intended single customer scope.
4. Run dry-run mode first.
5. Record the reported DB role, scope, time boundary, missing-row count, and configured bounds.
6. Confirm the estimated work fits the deployment change window. If it does not, reduce the time range or batch count and resume later.

Example:

```powershell
$env:DATABASE_RUNTIME_URL = '<runtime credential from approved secret store>'
$env:PHASE0B_BACKFILL_TENANT_ID = '<tenant>'
$env:PHASE0B_BACKFILL_ORGANIZATION_ID = '<organization>'
$env:PHASE0B_BACKFILL_ENVIRONMENT_ID = '<environment>'
$env:PHASE0B_BACKFILL_SINCE = '2026-09-01T00:00:00Z'
$env:PHASE0B_BACKFILL_BATCH_SIZE = '250'
$env:PHASE0B_BACKFILL_MAX_BATCHES = '4'
$env:PHASE0B_BACKFILL_PAUSE_MS = '250'
$env:PHASE0B_BACKFILL_DRY_RUN = '1'
node tools/phase0b/backfill-telemetry-processing.mjs
```

Do not log or paste `DATABASE_RUNTIME_URL` into tickets or release evidence.

## Execution

After reviewing dry-run output, remove `PHASE0B_BACKFILL_DRY_RUN` (or set it to `0`) and invoke the same bounded scope. Each batch executes in its own RLS-scoped transaction. Inserts are idempotent and use conflict-safe semantics, so an interrupted run can be resumed with the same parameters.

The tool uses row locking with `SKIP LOCKED` to avoid waiting indefinitely on rows another bounded backfill invocation is handling. It does not claim that concurrent broad production backfills are supported; operationally schedule one bounded invocation per intended customer scope unless the PostgreSQL qualification proves a higher-concurrency procedure.

## Observe while running

Record, where the environment exposes them:

- rows examined/inserted per batch
- elapsed time per invocation
- transaction duration
- DB CPU/IO
- WAL growth
- lock waits
- recovery backlog counts and oldest age
- autonomous recovery throughput after rows are seeded

Stop the run if transaction duration, lock pressure, WAL, or recovery backlog behavior exceeds the deployment's approved change budget. No fleet-size or throughput claim should be inferred without measurement.

## Failure / restart behavior

The operation is resumable. If the process exits between batches, rerun with the same explicit scope and window. Existing state/routing rows are not duplicated.

If a transaction fails, that transaction rolls back; do not advance the time window merely because earlier batches succeeded. Investigate the database error, preserve the same scope, and retry only after the cause is understood.

If RLS/role preflight fails, stop. Do not swap to a broader credential as a workaround.

## Completion

A historical backfill invocation is complete only for the explicitly configured scope/window and bounded work that it reports. It is not evidence that all retained telemetry for all tenants has been recovered.

After the backfill, validate that autonomous recovery drains eligible `pending`, `retryable_failure`, or `legacy_unknown` rows and that canonical terminal truth remains monotonic. PostgreSQL concurrency/runtime qualification remains a separate Phase 0C gate.

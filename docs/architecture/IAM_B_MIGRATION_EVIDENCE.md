# IAM-B.1 migration evidence

## Migration shape

Migration `042_iam_b_shadow_authorization.sql` is additive. It preserves `iam_users.role` and existing session and service-account authority while adding typed target authority, exact composite foreign keys, lifecycle guards, revision invalidation, and append-only decision receipts.

Migration `044_iam_b1_decision_authentication_context.sql` adds `authentication_context_summary` with a non-null empty-object default. Its check constraint accepts at most the reviewed keys `interactive`, `method`, `mfa`, and `stepUpPurpose`; validates typed and bounded values; and rejects additional fields.

## PostgreSQL qualification

Qualification uses PostgreSQL 16.14 with separate owner and runtime credentials. The runtime role is `NOSUPERUSER NOBYPASSRLS`. All ten IAM-B authority tables force row-level security, decision receipts are append only to runtime, and the scheduler has no IAM content access.

The main isolated database is `insideer_eye_iam_b1_test_20260928`. Migrations `001` through `044`, fixtures, idempotent seed/backfill, grants, RLS checks, receipts, invalidation, races, identity boundaries, and parity pass.

The read-only development-population clone is `insideer_eye_iam_b1_active_test_20260928`. It was cloned at migration 043, upgraded to 044, rebound five sessions, and produced 288 exact active-principal comparisons with zero differences. The source development database was not modified.

Migration 044 is also qualified on clean database `insideer_eye_iam_b1_clean_test_20261001` through all 44 migrations and on 043 clone `insideer_eye_iam_b1_upgrade_test_20261001` containing a pre-044 receipt. The upgraded receipt remains readable with `{"interactive":false,"method":"unknown"}`. Valid new contexts remain writable while a secret-shaped `access_token` field is rejected by the database constraint.

## Backfill behavior

`tools/iam-b-seed-backfill.mjs` is owner only and refuses the runtime identity. It loads exact catalogs, creates compatibility assignments for configured environments, binds identities by stable provider authority, tombstones stale identities, and prunes stale scopes, assignments, identities, and role permissions. Repeated execution converges without accumulating authority.

## Rollback and operational safety

The default remains `LEGACY`. Disabling a non-legacy mode returns execution to the unchanged legacy path while preserving target rows and receipts for diagnosis. Unknown mode values fall back to legacy in runtime parsing and are rejected by production configuration validation. No destructive schema rollback is required to restore legacy behavior.


# PostgreSQL setup for the Windows Development Preview

Status: supported source workflow prepared and offline-tested where stated; **fresh native provisioning acceptance NOT_EXECUTED**. This does not repeat or invalidate the historical30/30 native command-durability suite. Use only a newly authorized disposable local instance. Never use the owner's retained cluster, its files, identities or credentials.

## Authorities and prerequisites

Use PostgreSQL16.16 binaries, PowerShell7 and Node22.16.0/npm10.9.2. The PostgreSQL service account and filesystem location must be separately authorized. A one-shot setup administrator must be able to create the reviewed roles, set the scheduler's BYPASSRLS attribute, apply DDL and grant pg_monitor. That authority must never become an application connection. Use three independently generated256-bit application passwords from an approved protected secret store. No secret belongs in Git, a command argument, shell history or a troubleshooting export.

| Principal | Reviewed role boundary |
|---|---|
| Setup owner/administrator | Provisioning and migration only; not inherited by app processes |
| insideer_runtime | LOGIN, NOSUPERUSER, INHERIT, NOBYPASSRLS; exact runtime-role-grants.sql including pg_monitor without ADMIN OPTION |
| insideer_scheduler | LOGIN, NOSUPERUSER, NOINHERIT, BYPASSRLS for governed internal scheduler operations only |
| insideer_provider_admin | LOGIN, NOSUPERUSER, INHERIT, NOBYPASSRLS; identity administration only; event INSERT/SELECT, no UPDATE/DELETE |

## 1. PostgreSQL installation and a new database

Install the approved PostgreSQL distribution through your normal Windows administration process; this package does not install a system service or redistribute another machine's data image. Set PgBin to its actual binary directory. Check binaries without opening SQL:

```powershell
$PgBin = 'C:\Program Files\PostgreSQL\16\bin'
& (Join-Path $PgBin 'postgres.exe') --version
& (Join-Path $PgBin 'psql.exe') --version
```

The following is a dedicated foreground developer-cluster workflow, not a command to run on an existing installation. All creation/start/SQL operations require the designated machine's provisioning approval. Choose a new empty data root on a local volume; create it with the existing Agent package security helper, not inherited permissions. Reject reparse components and existing contents before initialization. Do not copy the owner's data directory. initdb prompts for the new bootstrap password; it is not placed on the command line.

```powershell
# Only after approved secure-directory preparation on the designated machine:
$PgData = Join-Path $env:LOCALAPPDATA 'InsideerEye-Preview-Postgres'
& (Join-Path $PgBin 'initdb.exe') -D $PgData -U insideer -A scram-sha-256 -W
& (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -o '-h 127.0.0.1 -p 55432' -w start
& (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p 55432 -U insideer -W insideer_eye
```

Stop if any native command returns nonzero. Verify the actual server data/config/HBA/ident paths, fresh system identity, literal loopback binding and exact database before writes. Clones may share system IDs: identity alone never establishes path authority. This optional dedicated-cluster example is not an automated/native-qualified installer. Existing organizational PostgreSQL may instead provision a dedicated insideer_eye database under its own approved isolation design.

## 2. Install the locked source dependencies

From the extracted Dashboard source directory:

```powershell
node --version
npm --version
npm ci
```

## 3. Canonical create → migrate → grant

In a short-lived setup process, inject DATABASE_URL for the approved setup authority and DATABASE_SSL, DATABASE_RUNTIME_PASSWORD, DATABASE_SCHEDULER_PASSWORD and DATABASE_PROVIDER_ADMIN_PASSWORD from the protected store. The role script requires all three distinct passwords. create may reset existing role passwords, so it is **provisioning**, never a recurring health check. Do not create plaintext environment files from real secrets.

```powershell
node scripts/bootstrap-database-roles.mjs create
node scripts/migrate-database.mjs
node scripts/bootstrap-database-roles.mjs grant
```

The source distribution contains all48 ordered migrations (through048_behavior_intelligence.sql) under database/migrations and the unchanged runtime/scheduler/provider-admin grant SQL under database/. No migration or grant substitution is required for insideer_eye. The 47-migration published baseline had115 FORCE-RLS tables,131 policy definitions and20 security-helper contracts. The isolated 48-migration runtime on 10 December 2026 retained121 FORCE-RLS tables,137 policies and22 helper contracts. Counts are a cross-check; authoritative definition and denial behavior must also match. New fresh-bootstrap native acceptance is a separate gate.

Close the setup process after completion. Do not retain its owner connection in Dashboard or scheduler. Use DATABASE_RUNTIME_URL, DATABASE_SCHEDULER_URL and DATABASE_PROVIDER_ADMIN_URL with their dedicated principals. Source environment examples are placeholders, not runnable credentials.

## 4. Runtime configuration and readiness

Follow [the canonical deployment guide](../PRODUCTION_DEPLOYMENT.md). Explicitly select INSIDEER_ENVIRONMENT and matching NEXT_PUBLIC_APP_ENV. Set APP_ORIGIN, INTERNAL_API_ORIGIN and INSIDEER_EYE_PUBLIC_BASE_URL to the approved origin. Local Development may use literal loopback with explicitly selected legacy-bearer mode only under its isolation contract; production service/remote transport retains HTTPS/mTLS and signed-command/policy trust. Do not enable TRUST_PROXY for convenience. Configure authorized operator authentication, signing authority, scheduler token and tenant/organization/environment bindings through protected stores.

```powershell
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

In a separate protected scheduler process, inject its reviewed environment/token, then override the container-host defaults:

```powershell
$env:HUNT_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/hunts/scheduled/run"
$env:INTEGRATION_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/integrations/scheduled/run"
$env:TELEMETRY_RECOVERY_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/telemetry/recovery/run"
$env:BEHAVIOR_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/behavior-intelligence/run"
$env:PLATFORM_SCHEDULER_HEARTBEAT_URL = "http://127.0.0.1:3162/api/internal/platform/runtime-heartbeat"
node runtime/scheduled-hunt-runner.mjs
```

Require the first scheduler.cycle_completed event and actual HTTP200 readiness before admitting Agent traffic:

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/live -TimeoutSec 10
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/ready -TimeoutSec 10
```

Authenticate using the dedicated operator, inspect the selected environment and verify foreign-environment denial. Synthetic data is optional, explicitly approved and labeled; never present it as native endpoint telemetry or import another device's identity.

## Stop, diagnose and roll back

Use Ctrl+C in the owned scheduler/application terminals and wait for their exact processes to exit. Stop PostgreSQL only if the installation owns that instance:

```powershell
& (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -m fast -w stop
& (Join-Path $PgBin 'pg_controldata.exe') -D $PgData
```

Verify clean shut down, closed owned listeners and protected-state preservation. Do not delete the data root as an automatic rollback. A failed partial migration needs the migrator ledger and authorized repair/restore, not silent rerun or schema downgrade. See [operations](../OPERATIONS_RUNBOOK.md), [backup/restore](../BACKUP_RESTORE.md), [security configuration](../SECURITY_CONFIGURATION.md), and [database tenancy](../DATABASE-TENANCY-CLASSIFICATION-0.63.md).

Common failures: missing provider password fails before connection; duplicate passwords fail closed; wrong role/grants require the canonical grant step with setup authority; stale scheduler readiness requires a successful cycle; rejected scope or signature requires the correct authority, not permissive defaults. Keep raw logs/private data out of support exports.

## Published distribution acceptance update

Canonical provisioning, all47 migrations, runtime/scheduler/provider-admin flags and grants, native catalog/RLS checks and restricted-role Backend startup passed same-host acceptance on2 December2026. [Exact scope, staged failures, completion and remaining limits](PUBLISHED_ACCEPTANCE.md). The original failed full-window cleanup is preserved; a separately authorized clone completion verified clean stop. This is not independent clean-machine or Agent service acceptance.

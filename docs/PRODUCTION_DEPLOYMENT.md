# Production Deployment

## Supported P0 topology

A2D5 P0 supports a production-candidate single-node application topology: one
Dashboard runtime, one scheduler runtime, one migration job, and PostgreSQL.
TLS termination, DNS, secrets, identity, database durability, monitoring, and
immutable backup storage are operator-owned external controls. The bundled
Compose file is a loopback qualification topology, not production
infrastructure. HA is unsupported until a deployment-specific topology is
qualified.

## Environment authority

Every strict runtime declares exactly one `INSIDEER_ENVIRONMENT` value:
`development`, `qualification`, `staging`, or `production`.
`NEXT_PUBLIC_APP_ENV` must match it. Development-only and qualification-only
variables are rejected outside their allowed profiles, and unknown
product-scoped variables fail closed.

Staging and production require:

- `NODE_ENV=production`, HTTPS origins, secure cookies, and trusted ingress;
- `DATABASE_SSL=verify-full`, separate runtime and scheduler principals, and a
  one-shot owner credential used only by the migrator;
- OIDC tenant authority or explicitly provisioned, governed break-glass access;
- externally injected secrets and backup key material;
- `DATABASE_RLS_MODE=enforced-all` and `PERSISTENCE_MODE=postgres`.

## Deployment order

1. Provision PostgreSQL, TLS ingress, DNS, identity, secret, monitoring, and
   backup authorities.
2. Populate separate migration and runtime environment boundaries from the
   examples. Never mount the migration environment into Dashboard or scheduler.
3. Validate the migration boundary, then run `node scripts/bootstrap-database-roles.mjs create` once with three distinct passwords injected into the process: `DATABASE_RUNTIME_PASSWORD`, `DATABASE_SCHEDULER_PASSWORD`, and `DATABASE_PROVIDER_ADMIN_PASSWORD`. This provisions credentials and must not be used as a passive health check. The owner credential belongs only to this setup process.
4. Run `node scripts/migrate-database.mjs` against a newly authorized database. The existing 47 migrations remain ordered and unchanged. Concurrent migrators serialize on the advisory lock.
5. Run `node scripts/bootstrap-database-roles.mjs grant`. This applies the exact runtime, scheduler and six-statement provider-admin contracts. It never substitutes owner credentials for the application runtime.
6. Validate each application environment with `node scripts/check-production-config.mjs --production`.
7. Start Dashboard and the separate scheduler from the same candidate.
8. Admit traffic only when liveness succeeds and readiness reports ready after a successful scheduler cycle.
9. Verify the schema head, role boundaries, FORCE RLS, scheduler heartbeat,
   recovery backlog, authentication authority, logs, metrics, and backup path.

`degraded` and `unhealthy` readiness are not traffic-ready. A degraded result
requires operator investigation; an unhealthy result blocks admission.

## Change and rollback boundary

Database down-migrations are not generally supported. Before a schema change,
take and independently test an encrypted backup. Recovery is forward repair or
authorized database restore. Exact release rollback, mixed-version support,
and disaster recovery are A2D5 P1 gates; P0 must not be promoted as a release.

## Windows team development preview

Node 22.16.0 / npm 10.9.2 and PostgreSQL 16 are the reviewed prerequisites. The latest retained native qualification used PostgreSQL 16.16. Use a fresh, explicitly authorized database named insideer_eye; never reuse another machine's cluster, DPAPI state or credentials. Keep all secrets in an approved protected store and inject them into owned processes. migration.env.example contains placeholders, not usable credentials. No secret value belongs in Git, shell history or troubleshooting exports.

For native source setup, use the create → migrate → grant order above, then start the reviewed Next application and runtime/scheduled-hunt-runner.mjs separately. Bind literal loopback and select the Development environment and legacy-bearer mode explicitly only for an approved isolated local configuration. Set INSIDEER_EYE_PUBLIC_BASE_URL explicitly; wait for the scheduler's first successful cycle and HTTP200 readiness. Use existing operations scripts rather than a new launcher. No fresh-machine commands were executed during this offline preparation.

The Docker/Compose implementation remains an alternative source path, not a Windows executable. bootstrap-roles now receives the provider-admin password through an explicit process environment binding. SETUP-LIVE delegates role grants to the canonical scripts; it does not maintain a second permissive grant implementation. Its legacy environment-file workflow and Docker installation have not been independently accepted in this phase. Do not run it against retained data.

Endpoint-only teammates do not need PostgreSQL, database passwords or the complete Backend. Central remote deployment requires separately reviewed TLS/mTLS ingress, real tenant/scope binding, signing authority and remote-connectivity acceptance. The owner's loopback development server must not be exposed to a LAN. Full local environments are for developers who need Backend/database work. Both fresh-machine journeys remain NOT_VERIFIED until independently executed.

The current UI fixes are limited to truthful terminal lifecycle rendering and metadata spacing. Native transaction/recovery evidence for the earlier exact source remains preserved; the changed installation/UI candidate needs its own acceptance before release. No release download is published.

## Native Windows command sequence (acceptance pending)

Run from the extracted source directory using PowerShell 7 and Node 22.16.0/npm 10.9.2. Obtain database provisioning approval first. The following commands deliberately contain no passwords and do not provision PostgreSQL itself. A database administrator must first create the dedicated owner and empty database using the organization's approved PostgreSQL workflow. Use three distinct protected passwords; the canonical role script can reset existing role credentials, so create is a provisioning operation, never a recurring health check.

```powershell
node --version
npm --version
npm ci
```

In a dedicated setup process, inject DATABASE_URL for the database owner, DATABASE_SSL, DATABASE_RUNTIME_PASSWORD, DATABASE_SCHEDULER_PASSWORD and DATABASE_PROVIDER_ADMIN_PASSWORD from the approved protected store. Do not type secret values into commands, put them in history, pass them as CLI arguments or reuse another endpoint's DPAPI ciphertext. Validate the migration boundary against deployment/environment-contract.mjs. Then, in order:

```powershell
node scripts/bootstrap-database-roles.mjs create
node scripts/migrate-database.mjs
node scripts/bootstrap-database-roles.mjs grant
```

Close that setup process to remove its owner authority. In new application/build processes, inject only the reviewed runtime environment from deployment/runtime.env.example, replacing every placeholder. DATABASE_RUNTIME_URL identifies insideer_runtime, DATABASE_SCHEDULER_URL identifies insideer_scheduler, and DATABASE_PROVIDER_ADMIN_URL identifies insideer_provider_admin; none may use the owner. Configure the explicitly authorized Development origin, tenant scope, operator authentication, command signer and Agent trust independently. Production/staging require their stricter HTTPS/mTLS/ingress and identity design. Do not copy the synthetic offline build environment from engineering receipts into a running installation.

```powershell
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

The production flag checks the built-runtime boundary; INSIDEER_ENVIRONMENT remains the explicitly selected deployment environment. The foreground application owns one literal loopback listener. In a separate protected scheduler process, inject the same scheduler token and set all four native scheduler URLs; the container hostname defaults are not valid for native Windows:

```powershell
$env:HUNT_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/hunts/scheduled/run"
$env:INTEGRATION_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/integrations/scheduled/run"
$env:TELEMETRY_RECOVERY_SCHEDULER_URL = "http://127.0.0.1:3162/api/internal/telemetry/recovery/run"
$env:PLATFORM_SCHEDULER_HEARTBEAT_URL = "http://127.0.0.1:3162/api/internal/platform/runtime-heartbeat"
node runtime/scheduled-hunt-runner.mjs
```

Verify after the first scheduler.cycle_completed event:

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/live -TimeoutSec 10
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/ready -TimeoutSec 10
```

Require HTTP 200 and a ready state; investigate degraded/unhealthy rather than bypassing it. Authenticate as the dedicated authorized operator, verify environment scope and foreign-environment denial before enrollment. Follow the Agent package's independent origin pin and secure one-use enrollment workflow only under explicit enrollment authority. Endpoint-only teammates use their own authorized central service and do not need database credentials.

For shutdown, use Ctrl+C in the owned scheduler and application terminals, wait for both processes to exit, and independently verify their exact listener/process identities. Stop PostgreSQL only if this installation owns the cluster, using the administrator-approved PostgreSQL lifecycle. Never kill processes by image name or remove shared data. Preserve encrypted backups before upgrades; do not downgrade a schema or clear endpoint nonce/journal state for rollback. See OPERATIONS_RUNBOOK.md, BACKUP_RESTORE.md and the coordinated team acceptance checklist. These commands were source-reviewed and the build was executed locally; the complete fresh-machine sequence has not been executed.

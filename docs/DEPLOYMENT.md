# Deploy and operate INSIDEER EYE

One control plane serves Windows and Linux endpoints: a Backend/Dashboard, PostgreSQL and one scheduler. Agents need an authorized origin and a separate enrolled device identity; they do not need database credentials. Behavior inference is an optional local worker, not a prerequisite for endpoint monitoring.

## Choose an operating profile

| Purpose | Existing configuration | Boundary |
| --- | --- | --- |
| Development | `INSIDEER_ENVIRONMENT=development`, matching `NEXT_PUBLIC_APP_ENV` | Explicit local operator authority; literal loopback HTTP permitted. Remote endpoints require an approved secure transport. |
| Evaluation | Dedicated `qualification` environment with `NODE_ENV=production` | Controlled fixtures separated from native/customer data; authentication, RLS and evidence attribution remain enforced. The technical enum remains `qualification` for compatibility. |
| Staging / Production | `staging` / `production`, matching public environment, `NODE_ENV=production` | HTTPS, secure cookies, validated database TLS, governed identity and deployment-specific external controls. See [Production deployment](PRODUCTION_DEPLOYMENT.md). |

Profile selection does not establish readiness or give an endpoint additional capabilities. Do not use another environment's credentials, database or Agent identity. Keep `.env`, runtime/migration environment files, model runtime paths and signing secrets private.

## Existing packaged Compose lifecycle

Prerequisites: Docker Desktop with Linux containers and the source version's locked dependencies/build inputs. Review the configuration prompts and supply dedicated secrets through the existing setup workflow. Installation/provisioning needs the environment owner's authority.

```powershell
# Initial configuration/build, or resume an incomplete setup:
.\START-INSIDEER-EYE.ps1 -NoOpen

# Subsequent ordinary startup; PostgreSQL volume is preserved:
.\START-LIVE.ps1 -NoOpen

# Inspect application/dependency health:
.\CHECK-LIVE.ps1

# Stop the Compose services without deleting data:
.\STOP-LIVE.ps1
```

These existing scripts operate Docker Compose, not a separately installed native PostgreSQL instance. The Compose application port is published on loopback by default. They do not enroll endpoints, configure public ingress or install Windows services. Do not use `RESET-LIVE.ps1` as a stop command: resetting storage is a separate destructive operation.

## Existing native developer lifecycle

Use Node22.16.0/npm10.9.2 and the reviewed PostgreSQL16.16 development baseline. Follow [Database setup](development-preview/DATABASE_SETUP.md) for the canonical owner/role/migration/grant sequence and protected environment injection. The current source has48 ordered migrations. The web runtime receives only the restricted runtime/provider authorities, never the owner URL; the scheduler has its dedicated runtime authority/token.

```powershell
npm ci --ignore-scripts
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

Use the version-matched prebuilt application when supplied rather than rebuilding unchanged source. In a second owned terminal, inject the scheduler's protected configuration, set its internal endpoint URLs as documented in Database setup, and run `node runtime/scheduled-hunt-runner.mjs`. Require `/api/health/ready` HTTP200 and a completed scheduler cycle before admitting endpoints. `live` proves process liveness only.

To stop native development, interrupt the owned scheduler/application terminals and wait for exit. Stop only the PostgreSQL instance owned by that installation using `pg_ctl -D <owned-data-directory> -m fast -w stop`. Verify its clean state and closed listeners. Compose stop commands do not manage native processes.

## Connect endpoints and enable behavior analysis

Use the component-specific [Windows installation guide](development-preview/TEAM_QUICK_START.md) and [Linux repository](https://github.com/bavlybibo/insideer-eye-linux-agent). Each device enrolls independently into the same authorized tenant/organization/environment. Capabilities and sensor reports determine available operations; OS names alone never grant command authority. Windows development CLI, production service and Linux non-root/systemd deployment have different privilege requirements.

The current controlled runtime demonstrated actual Backend/PostgreSQL/scheduler operation and genuine frozen-model inference; simultaneous Windows/Linux runtime remains unverified. Source compatibility and hosted tests do not establish that runtime milestone.

Behavior preparation/inference remain opt-in. Configure the existing CPU inference environment, canonical model directory and reviewed flags following [Behavior Intelligence](development-preview/BEHAVIOR_INTELLIGENCE.md). Use version-matched documentation rather than copying private runtime configuration. Complete actor bindings and independent daily provider coverage are required for native user-day preparation; missing collection is never treated as zero activity. Retained controlled inputs remain explicitly labeled. Scores do not trigger automatic response.

## Update, recover and diagnose

Back up the database/configuration before an authorized upgrade; use an immutable version-matched application image or package. Keep migration authority outside runtime processes. Preserve Agent identities and durable journals. A failed migration needs its ledger and an authorized recovery decision; never silently downgrade schema or delete the volume. Use [Operations](OPERATIONS_RUNBOOK.md), [Backup/restore](BACKUP_RESTORE.md) and [security configuration](SECURITY_CONFIGURATION.md). Share sanitized diagnostics, not environment files, credentials, raw customer activity or private keys.

The bundled topology is single-node. Container restart policy and ordinary process managers provide service lifecycle; no historical acceptance controller is required for continuous product operation. Production and HA acceptance remain deployment-specific gates.

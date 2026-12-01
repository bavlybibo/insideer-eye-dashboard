# Windows development-preview delivery status — 2026-12-01

The qualified result recovery and completion read-back are preserved. Installation/service, clean-machine and team release acceptance remain **NOT_VERIFIED**. New local fixes are uncommitted review candidates. There are no published download assets; historical test counts below apply only to their stated scopes. See [installation and deployment instructions](docs/PRODUCTION_DEPLOYMENT.md). Do not infer production readiness or managed Employee Companion availability from the historical development connection.

# INSIDEER EYE Dashboard

INSIDEER EYE Dashboard is the governed web control plane for endpoint security, SOC investigation, IT operations, response, identity and access administration, and employee support.

## Status

**QUALIFIED DEVELOPMENT SAFETY SNAPSHOT**

- **Current integrated Dashboard:** `0.63.3-r13.5-product-language-states`
- **Current Agent baseline:** `0.20.0-beta.5`
- **A2D3.2:** COMPLETE
- **Snapshot tag:** `snapshot-a2d3.2-2026-10-13`

This is not a production release and does not by itself establish deployment readiness. The Windows Agent is an external product, and Dashboard authorization is capability-led; it does not grant behavior from an Agent version string alone.

## What It Is

INSIDEER EYE connects endpoint telemetry and health with:

- SOC alert triage, detection engineering, hunting, graph investigation, and incidents;
- fleet visibility, endpoint operations, exposure analysis, and governed response;
- authoritative removable-device current inventory, history, response, policy, and readiness;
- role-aware operator, administrator, support, and Employee Companion experiences;
- scoped identity, role, permission, policy, audit, and access administration;
- attended support and verified operational workflows.

The product keeps observation, inference, requested action, execution, and verification as distinct states. Provider unavailability is represented directly rather than silently replaced with demo data.

## Architecture

```mermaid
flowchart LR
  A[Windows Agent] -->|Authenticated telemetry and control plane| S[Dashboard Services]
  S --> D[(PostgreSQL)]
  S --> W[Operator Workspaces]
  S --> E[Employee Workspace]
  I[External Identity Provider] -->|OIDC / SCIM boundary| S
  P[External Security and IT Providers] <--> S
```

- Browser clients use same-origin API routes and role-aware workspace registration.
- Service and repository layers validate contracts, scope, freshness, and provider truth.
- PostgreSQL is authoritative for production operational state and uses tenant, organization, and environment scoping with RLS.
- Agent APIs are versioned under the dedicated control-plane boundary; Agent source is not shipped in this repository.
- Identity providers retain authentication authority. The Dashboard maps verified identity into scoped application authorization.

See `docs/README.md`, `docs/architecture/`, `docs/AGENT-CONTROL-PLANE-INTEGRATION.md`, and `docs/VALIDATION.md` for maintained detail.

## Security Model

- Least-privilege service and database roles.
- Tenant, organization, and environment-scoped authorization.
- PostgreSQL row-level security and explicit repository boundaries.
- Typed endpoint actions; no arbitrary remote shell.
- Exact process targeting for process response.
- Idempotency, approval, audit, response receipts, and post-action verification.
- Explicit privacy, consent, retention, and sensitive-evidence boundaries.
- External identity-provider ownership with OIDC verification and scoped SCIM provisioning.

Production readiness additionally requires deployment-specific TLS, identity-provider trust, secret management, backup/restore evidence, immutable audit export, and operational monitoring.

## Repository Layout

```text
src/             Next.js application, workspaces, services, repositories
database/        Ordered PostgreSQL migrations
contracts/       Versioned Agent, identity, evidence, and platform contracts
tests/           Unit, integration, and browser tests
tools/           Architecture, security, product, and qualification audits
scripts/         Build, runtime, migration, and verification tooling
docs/            Product, architecture, security, and operations documentation
qualification/   Sanitized qualification summaries and source-safe records
```

## Getting Started

Required toolchain:

- Node.js `22.16.0`
- npm `10.9.2`
- PostgreSQL 16 for database-backed workflows
- Docker for the reproducible container gate

Install from the committed lockfile and create a local-only environment file:

```powershell
npm ci --no-audit --no-fund
Copy-Item .env.example .env.local
```

Replace placeholders only in `.env.local`; it is ignored by Git. Do not put real OIDC, SCIM, database, Agent enrollment, signing, session, or break-glass credentials in repository files.

For a PostgreSQL-backed local runtime, provision the database and least-privilege roles through the documented setup workflow, then apply migrations:

```powershell
npm run db:migrate
npm run dev
```

The development server defaults to the configured `APP_ORIGIN`. Local break-glass authentication is development-only and must remain disabled outside an explicitly configured local runtime.

## Validation

Canonical source and build gates:

```powershell
npm ci --no-audit --no-fund
npm run typecheck
npm run test:unit
npm run verify:quality
npm run build
docker build --tag insideer-eye-dashboard:dev .
```

Additional database and browser gates:

```powershell
npm run test:integration
npm run test:e2e
```

Integration and browser tests require their documented isolated PostgreSQL and browser prerequisites. CI pins the exact Node/npm toolchain and uses the committed lockfile.

## Configuration

`.env.example` documents local and optional variables. `.env.production.example` documents deployment placeholders. Generate all secrets outside Git and inject them through the local runtime or deployment secret manager.

Important boundaries:

- `NEXT_PUBLIC_*` values are browser-visible and must never contain secrets.
- Database owner credentials belong only to migration jobs.
- Runtime and scheduler use separate least-privilege database roles.
- Agent command-signing private keys remain server-side.
- Enrollment tokens, device credentials, cookies, and local auth hashes are runtime material.

## Current Boundaries

- A2D4 behavior and file-provenance expansion has not started.
- IAM-C.1 remains deferred.
- Physical USB-port enforcement is not provided; current USB controls apply at supported device, media, policy, and provider boundaries.
- External provider capability depends on configured, verified integrations.
- Accepted development qualification does not by itself establish public release readiness.

## Repository Safety

GitHub backs up source, lockfiles, migrations, contracts, tests, CI, and sanitized documentation. The source snapshot excludes runtime state, production databases, runtime session exports, browser cookies, endpoint identities, enrollment material, private signing keys, deployment secrets, and raw operational evidence.

The A2D3.2 snapshot tag is annotated but unsigned and remains immutable. Future qualified snapshots and releases should prefer signed commits and tags where operationally practical.

The current GitHub account plan does not provide repository rulesets or protected-`main` policy for these private repositories. The repositories remain private, and branch protection is not claimed as enabled.

See `SECURITY.md` and `CONTRIBUTING.md` before opening a change.

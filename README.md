# INSIDEER EYE · Dashboard & Backend

**Windows Development Preview · `windows-dev-preview-20261201.2` · 0.63.3-r13.5-product-language-states**

Authenticated Windows endpoint telemetry, policy and signed commands connect to a scoped PostgreSQL control plane and operator Dashboard. This private engineering preview includes durable command-result recovery; production certification, clean-machine acceptance and full Windows Service qualification remain open.

[Download this preview](https://github.com/bavlybibo/insideer-eye-dashboard/releases/tag/windows-dev-preview-20261201.2) · [Current installation guide](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/README.md) · [Exact release source](https://github.com/bavlybibo/insideer-eye-dashboard/tree/6122142fd80e896c01ae026cd41891b3c13fc83f) · [Source review PR #2](https://github.com/bavlybibo/insideer-eye-dashboard/pull/2)

## Start with the published kit

1. Download [the complete Windows Development Preview kit](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-windows-development-preview-20261201.2.zip) using your private-repository access.
2. Verify SHA-256 `87f5edfee1e333810203fd788849078a0047fceddc4f57a63ccd42c1f92e7d0d` before extraction.
3. Follow the [current Quick Start](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/TEAM_QUICK_START.md). Endpoint-only users connect an Agent to an approved central Backend; full-local developers provision their own PostgreSQL and Backend. Never copy another computer's identity, database or DPAPI ciphertext.

```powershell
$kit = '.\\insideer-eye-windows-development-preview-20261201.2.zip'
$expected = '87f5edfee1e333810203fd788849078a0047fceddc4f57a63ccd42c1f92e7d0d'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $kit).Hash.ToLowerInvariant() -cne $expected) { throw 'Checksum mismatch' }
Expand-Archive -LiteralPath $kit -DestinationPath '.\\insideer-preview'
```

The Windows executable is **unsigned**. Managed service installation retains production HTTPS/mTLS, command trust and ACL requirements. Do not disable Windows security protections. The Backend is a **source deployment**, requiring Node 22.16.0, npm 10.9.2 and PostgreSQL 16.16. Fresh same-host PostgreSQL bootstrap, Backend/scheduler readiness, authorized Dashboard login and environment denial have now passed from the actual published distribution. Windows Service and independent clean-machine acceptance remain open.

## Implemented architecture

```mermaid
flowchart LR
  A[Windows Agent] -->|Authenticated telemetry and result| B[Backend control plane]
  B -->|Policy and signed command| A
  B -->|Scoped transactions and RLS| P[(PostgreSQL)]
  U[Authorized Dashboard] --> B
  S[Separate scheduler] --> B
```

The Agent persists an immutable command result before delivery, recovers pending results after restart and validates the genuine Backend acknowledgement. Lost-response retry and one authoritative terminal result were verified. Database idempotency does not prove exactly-once external action effects; that independent historical witness remains unverified.

## Verified scope and installation limits

| Gate | Evidence / boundary |
|---|---|
| Current source CI | [Successful exact-source workflow](https://github.com/bavlybibo/insideer-eye-dashboard/actions/runs/46755560341); scoped tests and skips remain visible in the job receipts |
| Native PostgreSQL command-result durability | 30/30 historical exact-source native cases passed; preserved, not repeated for this preview acceptance |
| Real Agent recovery and Dashboard completion | Verified within the recorded integration scope; no historical command should be replayed |
| Fresh installation / Windows Service / clean machine | Acceptance remains open; unsigned ZIP is not a qualified MSI |
| Remote connectivity | Local loopback evidence does not qualify LAN/internet deployment |
| Linux / existing AI integration | Separate planned tracks after Windows acceptance |

[Architecture and recovery](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/ARCHITECTURE.md) · [Acceptance checklist](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/ACCEPTANCE.md) · [Current documentation](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/README.md)

## Published-package acceptance

[Native acceptance, preserved failures and exact limitations](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/PUBLISHED_ACCEPTANCE.md).

![Actual published Dashboard with an empty endpoint fleet](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/assets/fresh-preview-fleet.png?raw=true)

*Actual running product with a dedicated synthetic Development operator. No endpoint was enrolled; “Not collected” is the truthful fleet state. This image is not native telemetry or clean-machine acceptance.*

## Source history and review

This `main` branch is a historical snapshot. The current corrected product is on `codex/windows-development-preview-20261201` and the immutable preview tag above. PR #2 targets its reviewed qualification base, **not main**. Dashboard main and the preview have unrelated histories; this documentation-only update does not merge them.

<details>
<summary>Historical main snapshot documentation — use the preview links above for current installation</summary>

# INSIDEER EYE Dashboard

INSIDEER EYE Dashboard is the governed web control plane for endpoint security, SOC investigation, IT operations, response, identity and access administration, and employee support.

## Status

**QUALIFIED DEVELOPMENT SAFETY SNAPSHOT**

- **Current integrated Dashboard:** `0.63.3-r13.5-product-language-states`
- **Current Agent baseline:** `0.20.0-beta.4`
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


</details>

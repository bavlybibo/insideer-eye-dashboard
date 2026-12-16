<img src="docs/assets/insideer-eye-mark.svg" width="44" alt="INSIDEER EYE shield and eye mark">

# INSIDEER EYE · Dashboard & Backend

The authenticated control plane and operator interface for Windows and Linux endpoints: scoped endpoint telemetry, policy, signed commands, durable outcomes and independent audit evidence backed by PostgreSQL.

**[Private Development Preview](https://github.com/bavlybibo/insideer-eye-dashboard/releases/tag/windows-dev-preview-20261201.2) · source deployment · same-host Backend acceptance verified; Windows service acceptance pending**

[Downloads](#downloads) · [Setup](#installation) · [Architecture](#architecture) · [Database](#database-and-authority) · [Capabilities](#capability-maturity) · [Windows Agent](https://github.com/bavlybibo/insideer-eye-agent)

**Current engineering source: `0.63.3-r13.7-operations-preview`** — commercial analyst workflows and opt-in end-of-day Behavior Intelligence. [Current implementation and operating model](docs/development-preview/BEHAVIOR_INTELLIGENCE.md) · [Install, configure, start and stop](docs/DEPLOYMENT.md). This source is under review in [PR #7](https://github.com/bavlybibo/insideer-eye-dashboard/pull/7); it is not the immutable Windows download below. Simultaneous native Windows/Linux operation remains unverified.

| Identity | Exact published release scope |
|---|---|
| Dashboard / Backend |0.63.3-r13.5-product-language-states |
| Coordinated release |windows-dev-preview-20261201.2 |
| Tagged source |[6122142fd80e896c01ae026cd41891b3c13fc83f](https://github.com/bavlybibo/insideer-eye-dashboard/commit/6122142fd80e896c01ae026cd41891b3c13fc83f) · treea24d8271c9550549d0ecfd8c675876adcfae6c73 |
| Compatible Agent |0.20.0-beta.5 · [000fe6c0c39b985d7d6d4736e457d87d553bdec0](https://github.com/bavlybibo/insideer-eye-agent/commit/000fe6c0c39b985d7d6d4736e457d87d553bdec0) · qualified EXE SHA-2561ca6358c8e44e72597e4963e6b7c7a92880b6be9846652b16ae931a2d0740fcd |
| Toolchain |Node22.16.0 · npm10.9.2 · PostgreSQL16.16; PowerShell7 for Windows procedures |

This repository contains the Next application/API, authorization and PostgreSQL repositories, migration/bootstrap tooling and separate scheduler entrypoint. It does not contain the Windows Agent executable or a standalone Dashboard installer. The existing source/container paths remain supported engineering mechanisms; fresh installation acceptance is a separate gate.

## Architecture

```mermaid
flowchart LR
  A["Windows Agent<br/>DPAPI identity + durable journal"] -->|"authenticated heartbeat, telemetry, result"| B["Backend control plane<br/>validation · authorization · scope"]
  B -->|"validated policy and signed commands"| A
  B -->|"scoped transaction and RLS"| P[("PostgreSQL16.16<br/>events · results · authoritative audit")]
  U["Authorized Dashboard browser"] --> B
  S["Separate scheduler<br/>readiness heartbeat"] --> B
```

[Architecture and recovery semantics](docs/development-preview/ARCHITECTURE.md) · [Control-plane implementation](docs/CONTROL-PLANE-ARCHITECTURE.md)

![Actual completed-command component rendered with a labeled synthetic offline fixture](docs/assets/command-lifecycle-fixture-desktop.png)

*Actual source component and production CSS, synthetic offline UI fixture. No command was issued for this image; it is not live endpoint telemetry or a full Dashboard runtime acceptance.* [Mobile rendering](docs/assets/command-lifecycle-fixture-mobile.png) · [Screenshot provenance](docs/development-preview/SCREENSHOTS.md)

## Current engineering candidate

Source version **0.63.3-r13.7-operations-preview** adds endpoint delivery filters, device-scoped activity and [Behavior Intelligence](docs/development-preview/BEHAVIOR_INTELLIGENCE.md). The [native lifecycle](docs/DEPLOYMENT.md) supports the shared PostgreSQL, Backend and scheduler installation. Windows beta.7 and Linux 0.39.0-dev.5 streamed to the same development environment. The retained short-window experiment is separate from daily scoring, which requires independently established source coverage. The immutable downloads below retain their original versions.

## Downloads

Private repository access is required. Every listed release asset was downloaded under the authorized owner account and its size/SHA-256 independently matched. Repository pull/write access was verified for the four existing collaborators; their independent downloads and installation remain unverified.

| Asset | Platform | Purpose / version | Size | Integrity |
|---|---|---|---|---|
| [insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip) | Node source | Complete Backend/Dashboard deployment source · 0.63.3-r13.5-product-language-states | 2,686,132 B | [SHA-256](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |
| [insideer-eye-windows-development-preview-20261201.2.zip](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/insideer-eye-windows-development-preview-20261201.2.zip) | Windows development | Compatible Agent + Backend + setup/acceptance kit · 2026.12.01.2 | 11,129,735 B | [SHA-256](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |

[Manifest](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/RELEASE_MANIFEST.json) · [Committed provenance](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/COMMITTED_RELEASE_PROVENANCE.json) · [SHA256SUMS](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) · [Compatible Agent assets](https://github.com/bavlybibo/insideer-eye-agent/releases/tag/windows-dev-preview-20261201.2)

A source ZIP is not a standalone prebuilt application. No portable prebuilt runtime or Docker image is claimed by this release. Immutable archives retain creation-time local-snapshot metadata; the current Release/manifest maps them to committed source and current publication status. Documentation advances separately on this branch; source tags are not moved.

## Installation

### Full-local Backend developers

Use a newly authorized PostgreSQL instance and your own protected secrets. Never copy the owner's retained cluster, device identity or DPAPI ciphertext. Verify then extract:

```powershell
$expected = '26a18fc9a00b8c7ff337e4ec2ce155b8e4f6ae63ae2943150b64a50e751c3874'
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath '.\insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip').Hash.ToLowerInvariant()
if ($actual -cne $expected) { throw 'Checksum mismatch' }
Expand-Archive -LiteralPath '.\insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip' -DestinationPath '.\backend-preview'
Set-Location .\backend-preview\source
node --version
npm --version
npm ci
```

Follow [the fresh PostgreSQL guide](docs/development-preview/DATABASE_SETUP.md) for prerequisite checks, dedicated database creation, one-shot administrator authority and protected injection of three distinct role passwords. Execute the actual canonical sequence only under provisioning authority:

```powershell
node scripts/bootstrap-database-roles.mjs create
node scripts/migrate-database.mjs
node scripts/bootstrap-database-roles.mjs grant
```

Close that setup process. Inject only the reviewed runtime environment with dedicated runtime/scheduler/provider-admin URLs, matching environment/origin/scope, authorized operator authentication, scheduler authority and command-signing configuration. Owner credentials must never enter an application process.

```powershell
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

Run the separate scheduler with its four explicitly configured native loopback URLs and protected token, as documented in [deployment](docs/PRODUCTION_DEPLOYMENT.md). Require its first successful cycle and actual HTTP200 readiness:

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/live -TimeoutSec 10
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/ready -TimeoutSec 10
```

Authenticate as the dedicated authorized operator; verify the selected tenant/organization/environment and foreign-environment denial. degraded/unhealthy is not ready. These source-reviewed commands and local build do not claim a completed fresh-machine setup journey.

### Endpoint-only Windows users

Install the [Agent preview](https://github.com/bavlybibo/insideer-eye-agent/releases/tag/windows-dev-preview-20261201.2) against an approved central service; do not distribute database credentials to endpoints. Administrator/service installation, protected identity, the [MSVC runtime prerequisite](docs/development-preview/RUNTIME_PREREQUISITES.md), HTTPS/mTLS and signing requirements remain separate from standard-user CLI development. The owner's loopback qualification is not remote ingress acceptance.

### Source review and independent acceptance

The complete source archive includes package-lock.json, all47 migrations, three reviewed role-grant scripts, environment examples, tests, scheduler and installation/operations documentation. [Quick Start](docs/development-preview/TEAM_QUICK_START.md) and [acceptance checklist](docs/development-preview/ACCEPTANCE.md) distinguish source review, same-host/offline checks, actual SCM installation and genuinely clean-machine acceptance. No independent Windows host is available yet.

## Database and authority

| Boundary | Reviewed contract |
|---|---|
| Setup administrator |One-shot provision/migrate/grant; never application runtime |
| insideer_runtime |NOSUPERUSER/NOBYPASSRLS; transaction-local authenticated scope; exact runtime grants |
| insideer_scheduler |Separate NOINHERIT/BYPASSRLS principal for governed internal work; no normal request substitution |
| insideer_provider_admin |NOSUPERUSER/NOBYPASSRLS; restricted identity administration; append-only identity events |
| Schema |47 ordered migrations; qualified115 FORCE-RLS tables,131 policies,20 helper contracts; definitions and behavior matter beyond counts |

[Fresh setup](docs/development-preview/DATABASE_SETUP.md) · [Migrations](database/migrations) · [Runtime grants](database/runtime-role-grants.sql) · [Scheduler grants](database/scheduler-role-grants.sql) · [Provider grants](database/provider-admin-role-grants.sql) · [Tenancy/RLS](docs/DATABASE-TENANCY-CLASSIFICATION-0.63.md)

The provider-admin bootstrap correction is now **native-verified from the published distribution on the same host**; see [the staged acceptance evidence](docs/development-preview/PUBLISHED_ACCEPTANCE.md). The historical native PostgreSQL30/30 transaction/authentication/RLS suite remains qualified on its exact earlier implementation tree. It is not a PASS for a newly installed database. Synthetic records are optional, explicitly approved and labeled; they are never presented as native endpoint events.

## Capability maturity

| Capability | Actual qualification |
|---|---|
| Authenticated heartbeat, native file telemetry and Activity visibility |Scoped real Windows runtime PASS; freshness/empty-queue projection correction retained |
| Policy delivery, application and acknowledgement |Scoped live evidence PASS |
| Signed command execution and durable result recovery |Real execution, restart survival, COMMIT, lost response, natural identical retry, genuine ACK and completed Dashboard state verified |
| Transaction/RLS/audit semantics |30/30 native PostgreSQL cases PASS on documented exact source |
| Command timeline/metadata UI |Affected rendering tests and3 file-only actual-component browser viewports PASS |
| Fresh bootstrap / service / clean installation |Fresh same-host bootstrap and Backend startup verified; Windows service and clean installation remain pending |
| Employee Companion/session bridge |Integrated implementation; managed bridge disabled pending native matrix |
| Linux and existing AI integration |Planned separate tracks; not activated here |

## Security and reliability

Agent identity/scope, request schemas, authorization and signed receipts are checked before persistence. Terminal command state, result and authoritative audit use the reviewed transaction boundary. RLS and least-privilege principals remain enforced. Expired/revoked credential and cross-scope denials retain their native evidence. Browser/operator authorization is distinct from device and scheduler authority.

A genuine ACK and idempotent result persistence do not prove exactly-once external effects. The independent historical action-effect witness remains NOT_VERIFIED; do not reopen that command or use policy-cache immutability as a substitute. Long-lived credential-renewal/expiry consistency and complete interruption/security qualification remain open. No credential was silently extended.

[Security model](docs/SECURITY_MODEL.md) · [Authentication/configuration](docs/SECURITY_CONFIGURATION.md) · [RBAC](docs/RBAC.md) · [Agent boundaries](docs/AGENT-SECURITY-BOUNDARIES.md)

## Development and quality

Pinned Node/npm and a locked dependency tree are required. Use the existing source gates; database/browser integration needs its approved environment.

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run verify:quality
npm run build
```

Historical Backend341 units and current28 affected tests, typecheck/lint/build are scoped receipts, not copied hosted CI passes. [Quality workflow](.github/workflows/quality.yml), [testing](docs/TESTING.md), [extension points](docs/EXTENSION-POINTS.md), and the active preview PR expose the current checks. No required check is bypassed and main is not rewritten. The reviewed source lineage is separate from the unrelated Dashboard main history.

## Operate, recover and troubleshoot

[Operations](docs/OPERATIONS_RUNBOOK.md) · [Backup/restore](docs/BACKUP_RESTORE.md) · [Deployment](docs/PRODUCTION_DEPLOYMENT.md) · [Release process](docs/RELEASE_PROCESS.md) · [Changelog](CHANGELOG.md)

| Symptom | Correct response |
|---|---|
| Bootstrap rejects provider password |Supply all three distinct passwords through the protected setup process; do not use create as a health check |
| Permission/RLS denial |Verify dedicated role, exact reviewed grants and authenticated scope; never switch the app to owner/superuser |
| Readiness503/degraded |Wait for first successful scheduler cycle; diagnose database/schema/role/backlog/heartbeat evidence |
| Origin, environment or signature rejected |Correct the configured authority; do not add proxy trust or permissive fallback |
| Lost result response |Preserve immutable pending result; use authenticated natural retry and audit witnesses, not manual replay |
| Migration/upgrade failure |Preserve ledger and encrypted backup; authorized repair/restore, no silent schema downgrade |

Stop owned foreground app/scheduler processes cleanly and stop PostgreSQL only if the installation owns the instance. Never terminate processes by image name or delete shared state. Report private issues with exact version/commit/asset hash and sanitized diagnostics; exclude credentials, identities, keys, raw telemetry and browser sessions.

## Remaining release gates

Same-host SCM/upgrade/uninstall, privileged/genuine second-user/session/ETW coverage, remote TLS/mTLS, independent clean-machine installation, independent teammate installation and signing/MSI acceptance remain open. WINDOWS_BASELINE_QUALIFIED, INTEGRATION_READY, TEAM_READY and RELEASE_READY remain **NO**. [Release notes](docs/development-preview/RELEASE_NOTES.md) describe the preserved successful database/recovery dimensions separately.


Revision2 restores canonical transactional role-attribute and scheduler-privilege readbacks before COMMIT. The24 focused bootstrap cases and123 security assertions pass;13 adverse cases reproduce the omission in revision1. Migrations, grant SQL and the Agent binary remain unchanged. Fresh native provisioning and same-host Backend startup are now verified by the separately scoped published-distribution acceptance.

## Published-distribution acceptance — 2 December 2026

The actual revision2 kit was downloaded and checksum-verified, its locked dependencies installed with empty owner-independent npm configuration, and its canonical fresh PostgreSQL setup and production Backend/scheduler/authentication operated successfully. [Staged native evidence, genuine empty-fleet screenshot and remaining limits](https://github.com/bavlybibo/insideer-eye-dashboard/blob/codex/windows-development-preview-20261201/docs/development-preview/PUBLISHED_ACCEPTANCE.md). The original failed full-window cleanup and separate successful completion remain distinct receipts. Agent/service, clean-machine and team installation are not inferred.

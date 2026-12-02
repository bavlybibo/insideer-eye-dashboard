<p align="center"><img src="docs/readme/system-overview.svg" width="100%" alt="Control plane architecture: authenticated ingress, scoped services, PostgreSQL and operator workspace"></p>

# INSIDEER EYE / Control Plane

A PostgreSQL-backed security control plane and operator workspace for endpoint visibility, policy, governed response and audit. INSIDEER EYE separates what an endpoint reports, what an operator requests and what the server actually verifies.

**Windows Development Preview · 2026.12.01.2** — private engineering release

[**Download complete kit**](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-windows-development-preview-20261201.2.zip) &nbsp;·&nbsp; [Backend releases](https://github.com/bavlybibo/insideer-eye-dashboard/releases/tag/windows-dev-preview-20261201.2) &nbsp;·&nbsp; [Quick start](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/TEAM_QUICK_START.md) &nbsp;·&nbsp; [Acceptance evidence](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/PUBLISHED_ACCEPTANCE.md)

> [!IMPORTANT]
> This is the current published engineering preview, not a production release. The default branch retains historical source; use the tagged release or the [current preview source](https://github.com/bavlybibo/insideer-eye-dashboard/tree/1cd5e8edd423941643f84793ecbf4aaf27123627) for development. The Windows Agent is unsigned; native Service, clean-machine and remote deployment acceptance are still open.

## Release center

| Package | Version / format | Size |
| :--- | :--- | ---: |
| [Complete Windows kit](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-windows-development-preview-20261201.2.zip) | Agent + Backend source + setup guides | 10.61 MiB |
| [Windows Agent x64](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-agent-0.20.0-beta.5-windows-x64-development-preview.zip) | 0.20.0-beta.5 · unsigned ZIP | 6.08 MiB |
| [Agent source](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-agent-0.20.0-beta.5-engineering-096c66affa69.zip) | Rust · exact release source | 2.20 MiB |
| [Backend & Dashboard source](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip) | 0.63.3-r13.5 · Node / Next.js | 2.56 MiB |

[Agent SHA-256 checksums](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) · [Backend SHA-256 checksums](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) · [Release manifest](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/RELEASE_MANIFEST.json) · [Build provenance](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/COMMITTED_RELEASE_PROVENANCE.json) · [Dependency audit review](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/DEPENDENCY_AUDIT_REVIEW.md)

Sign in with a collaborator account. All 18 revision-2 assets were downloaded again and checked by SHA-256 in the release delivery. The Backend archive is source, not a standalone executable or published Docker image.

## Product workspace

[![Actual running INSIDEER EYE fleet workspace](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/assets/fresh-preview-fleet.png?raw=true)](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/PUBLISHED_ACCEPTANCE.md)

*Actual running published Backend and Dashboard, with a dedicated synthetic development operator. No endpoint was enrolled; “Not collected” reflects the real empty-fleet state.*

<details>
<summary>Inspect the completed command lifecycle</summary>

![Actual command component with labeled synthetic offline fixture](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/assets/command-lifecycle-fixture-desktop.png?raw=true)

*Actual React component and production CSS using synthetic offline data, not a live command capture.* [Screenshot provenance](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/SCREENSHOTS.md)

</details>

## What the control plane does

| Workspace / layer | Responsibility |
| :--- | :--- |
| Fleet and activity | Device identity, heartbeat, native telemetry, health and evidence-aware coverage. |
| Security operations | Investigation, alerts, incidents and governed response surfaces; provider-specific readiness varies. |
| Policy and commands | Validate authority, scope, signatures and command transitions; receive immutable results and acknowledge committed outcomes. |
| Identity and governance | Operator and device authority, role-aware workspaces, tenant/organization/environment boundaries, independent audits. |
| Persistence and scheduling | PostgreSQL transactions and RLS; a separately configured scheduler for governed internal work. |

### Database authority

| Principal | Boundary |
| :--- | :--- |
| Bootstrap owner | One-shot database creation, migration and grants. Never application runtime. |
| `insideer_runtime` | Restricted normal requests; authenticated transaction-local scope and RLS. |
| `insideer_scheduler` | Separate governed internal principal with reviewed routing privileges. |
| `insideer_provider_admin` | Restricted identity administration; append-only identity history. |

**47 migrations · 115 FORCE-RLS tables · 131 policies · 20 helper definitions** were checked in the fresh same-host native bootstrap. These counts describe the observed catalog; they do not substitute for privilege and behavior verification.

## Start here — local development

Prerequisites: Node.js **22.16.0**, npm **10.9.2**, PostgreSQL **16.16**, PowerShell 7. Use a new authorized database and independent secrets. Never copy the retained developer cluster or a teammate's identity.

```powershell
$zip = '.\insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip'
$sha = '26a18fc9a00b8c7ff337e4ec2ce155b8e4f6ae63ae2943150b64a50e751c3874'
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -cne $sha) {
    throw 'Package checksum mismatch'
}
Expand-Archive -LiteralPath $zip -DestinationPath '.\backend-preview'
Set-Location .\backend-preview\source
npm ci
```

**1 / Provision PostgreSQL.** Follow the [database guide](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md) to prepare the database, setup administrator and distinct protected role credentials. Under that setup authority:

```powershell
node scripts/bootstrap-database-roles.mjs create
node scripts/migrate-database.mjs
node scripts/bootstrap-database-roles.mjs grant
```

**2 / Configure and start the application.** Close the setup process and inject the documented runtime-only environment. No owner credential belongs in the app.

```powershell
npm run runtime:check
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

**3 / Start the separate scheduler** with its documented four URLs and protected token. See [deployment](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/PRODUCTION_DEPLOYMENT.md). Require the first successful cycle, then check both endpoints:

```powershell
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/live -TimeoutSec 10
Invoke-WebRequest -Uri http://127.0.0.1:3162/api/health/ready -TimeoutSec 10
```

Open the local Dashboard and authenticate through the configured authorized operator workflow. The qualified local Development login is not production SSO/MFA certification. Stop owned processes and the database cleanly when finished. Remote ingress/TLS acceptance is separate.

[Full setup and database guide](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md) · [Backup and restore](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/BACKUP_RESTORE.md) · [Operations](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/OPERATIONS_RUNBOOK.md) · [Compatible endpoint Agent](https://github.com/bavlybibo/insideer-eye-agent)

## Engineering evidence

| Verification | Observed result |
| :--- | :--- |
| [Windows Agent CI](https://github.com/bavlybibo/insideer-eye-agent/actions/runs/46864054005) | 212 passed / 4 ignored on corrected preview source |
| [Backend preview CI](https://github.com/bavlybibo/insideer-eye-dashboard/actions/runs/46859893406) | All four jobs passed; production and Docker build gates |
| Native command durability | Historical exact-source PostgreSQL 30/30; actual result COMMIT/retry/ACK and Dashboard completion verified |
| Published Backend distribution | Fresh locked install, canonical database bootstrap, scheduler, HTTP 200 readiness, authenticated login and foreign-scope HTTP 403 verified on the same host |
| Native Windows Service / signed MSI / clean machine | Not verified; unsigned engineering ZIP |
| Independent exactly-once external action effects | Not verified; database idempotency is a distinct guarantee |

[Published acceptance and preserved failure history](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/PUBLISHED_ACCEPTANCE.md) · [Source and artifact provenance](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/COMMITTED_RELEASE_PROVENANCE.json)

The Cargo advisory remains open at the dependency-version level; the published executable has a scoped build-specific applicability review. No claim of a patched library, production certification or complete end-to-end qualification is made.

## Developer reference

| Topic | Guide |
| :--- | :--- |
| Architecture and recovery semantics | [Architecture](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/ARCHITECTURE.md) |
| Setup and onboarding | [Team quick start](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/TEAM_QUICK_START.md) |
| Acceptance and known limits | [Acceptance checklist](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/ACCEPTANCE.md) |
| Release history | [Release notes](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/RELEASE_NOTES.md) |
| Security and authorization | [Security model](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/SECURITY_MODEL.md) · [RBAC](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/RBAC.md) |
| Database and persistence | [Database setup](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md) · [Migrations](https://github.com/bavlybibo/insideer-eye-dashboard/tree/1cd5e8edd423941643f84793ecbf4aaf27123627/database/migrations) |

<details>
<summary>Exact source lineage, historical engineering and review</summary>

- Immutable Agent release source: [000fe6c](https://github.com/bavlybibo/insideer-eye-agent/commit/000fe6c0c39b985d7d6d4736e457d87d553bdec0).
- Immutable Backend release source: [6122142](https://github.com/bavlybibo/insideer-eye-dashboard/commit/6122142fd80e896c01ae026cd41891b3c13fc83f).
- Current reviewed preview: [source](https://github.com/bavlybibo/insideer-eye-dashboard/tree/1cd5e8edd423941643f84793ecbf4aaf27123627) · [PR #2](https://github.com/bavlybibo/insideer-eye-dashboard/pull/2).
- [Previous main README at its original commit](https://github.com/bavlybibo/insideer-eye-dashboard/blob/04aa64c2a54f380797318a11f77696cf0f66d518/README.md). Historical release labels are not current acceptance evidence.
- [Main integration/legacy CI review PR #3](https://github.com/bavlybibo/insideer-eye-dashboard/pull/3); this landing page does not merge its product or lockfile changes.

</details>

---

**INSIDEER EYE** · Windows engineering preview · Private team development

Linux and integration of the existing AI work remain separate development tracks. Service, signing, independent installation, team operational acceptance and production release remain open. Keep credentials, personal telemetry, private keys and raw evidence out of Git.

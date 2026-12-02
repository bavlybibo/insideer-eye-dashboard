<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/identity-dark.svg">
  <img src="docs/readme/identity-light.svg" width="480" alt="INSIDEER EYE — endpoint security engineering">
</picture>

# Control plane & Dashboard

One operator workspace for endpoint visibility, policy and governed response. The Backend authenticates devices and operators, commits scoped results to PostgreSQL and gives the Dashboard an auditable view of what actually happened.

**Private Development Preview · 2026.12.01.2**  
[Download](#download) · [Get started](#get-started) · [Architecture](#one-product-shared-authority) · [Engineering status](docs/readme/ENGINEERING_STATUS.md) · [Documentation](#documentation)

![Actual INSIDEER EYE endpoint fleet workspace](docs/readme/product-fleet.png)

*Actual published application, captured during fresh same-host acceptance. A dedicated synthetic operator and an intentionally empty fleet: no endpoint or telemetry was invented. [Capture provenance](docs/readme/VISUALS.md).*

## Download

| Download | Version · contents | Size | Integrity |
| :--- | :--- | ---: | :--- |
| [Complete development kit](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-windows-development-preview-20261201.2.zip) | 2026.12.01.2 · Windows x64 + control-plane source + guides | 10.61 MiB | [SHA-256](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |
| [Windows Agent](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-agent-0.20.0-beta.5-windows-x64-development-preview.zip) | 0.20.0-beta.5 · unsigned executable and deployment helpers | 6.08 MiB | [SHA-256](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |
| [Agent source](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/insideer-eye-agent-0.20.0-beta.5-engineering-096c66affa69.zip) | 0.20.0-beta.5 · Rust source | 2.20 MiB | [SHA-256](https://github.com/bavlybibo/insideer-eye-agent/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |
| [Backend + Dashboard source](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/insideer-eye-dashboard-0.63.3-r13.5-product-language-states-engineering-a24d8271c955.zip) | 0.63.3-r13.5-product-language-states · locked Node / Next.js project | 2.56 MiB | [SHA-256](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/SHA256SUMS.txt) |

Private downloads require an authorized GitHub collaborator account. The Backend package is source, not a standalone executable. The Windows binary is **unsigned**; this preview does not establish Windows Service, clean-machine or remote-deployment acceptance.

[Release notes](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/RELEASE_NOTES.md) · [Compatibility](docs/readme/ENGINEERING_STATUS.md#immutable-inputs) · [Provenance](https://github.com/bavlybibo/insideer-eye-dashboard/releases/download/windows-dev-preview-20261201.2/COMMITTED_RELEASE_PROVENANCE.json)

## Get started

**Run a full local environment.** Use Node **22.16.0**, npm **10.9.2**, PostgreSQL **16.16** and PowerShell 7. Extract the verified Backend source ZIP, enter its `source` directory, then install locked dependencies:

```powershell
npm ci
```

Follow the [database setup guide](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md) to create an independent private database and distinct secrets. Under setup-only authority, run the canonical sequence:

```powershell
node scripts/bootstrap-database-roles.mjs create
node scripts/migrate-database.mjs
node scripts/bootstrap-database-roles.mjs grant
```

Remove setup authority from the application environment. Configure runtime-only credentials and signing trust, then:

```powershell
npm run config:check:production
npm run build
npm run start -- -H 127.0.0.1 -p 3162
```

Start the [separate scheduler](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/PRODUCTION_DEPLOYMENT.md) with its scoped configuration. Require HTTP 200 from `/api/health/live` and `/api/health/ready`, then authenticate through the configured operator workflow. [Operations](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/OPERATIONS_RUNBOOK.md) covers shutdown; [troubleshooting](docs/readme/ONBOARDING.md) covers missing prerequisites. Endpoint-only teammates do **not** need PostgreSQL.

**Review source without installing.** Use the [immutable release tag](https://github.com/bavlybibo/insideer-eye-dashboard/tree/windows-dev-preview-20261201.2) or [reviewed preview lineage](https://github.com/bavlybibo/insideer-eye-dashboard/tree/1cd5e8edd423941643f84793ecbf4aaf27123627), then [Contributing](CONTRIBUTING.md). The default branch has a separate historical lineage; its external Agent fixtures pin 0.20.0-beta.3 and use capability-based contracts. Default-branch documentation does not merge those product histories.

## One product, shared authority

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/system-overview-dark.svg">
  <img src="docs/readme/system-overview.svg" width="600" alt="Windows and Linux endpoints use one authenticated Backend, one PostgreSQL database and one Dashboard. The scheduler uses separate authority. Linux simultaneous integration is not yet verified.">
</picture>

| Control-plane responsibility | Current boundary |
| :--- | :--- |
| Fleet and activity | Endpoint identity, OS, heartbeat, telemetry and evidence-aware provider state. |
| Policy and response | Scoped authority, signed command lifecycle and immutable result acceptance. |
| Persistence | Atomic terminal-state/result/audit transactions; RLS and least-privilege roles. |
| Workspaces | Fleet, Activity, investigations, policy and operations surfaces; provider readiness varies. |
| Scheduling | A separate restricted principal for governed internal work, not owner authority. |

Windows remains the published Windows preview. The [Linux Agent engineering preview](https://github.com/bavlybibo/insideer-eye-linux-agent/releases/tag/linux-engineering-preview-20261202.1) now provides reviewed Python source, an unsigned zipapp, locked dependencies and verified downloads. Hosted Linux CI passed on Python 3.10, 3.12 and 3.14; the [shared platform correction](https://github.com/bavlybibo/insideer-eye-dashboard/pull/5) remains under review. **Simultaneous Windows/Linux operation is not yet qualified**. Unsupported capabilities must remain unavailable. AI integration is outside this milestone and is not a prerequisite for the non-AI baseline.

## Reliability with evidence

Persisted result → same-identity recovery → PostgreSQL COMMIT → lost response → identical retry → genuine ACK → delivered journal.

That recovery path and Dashboard completion were observed in real Windows runtime. Native PostgreSQL durability passed **30/30** cases; the downloaded Backend passed fresh same-host provisioning, scheduler readiness, authentication and foreign-environment **HTTP 403**. Database idempotency does **not** prove exactly-once external action effects; that independent historical witness remains unverified.

[Windows preview CI · 212 passed / 4 ignored](https://github.com/bavlybibo/insideer-eye-agent/actions/runs/46864054005) · [Backend preview CI · four jobs passed](https://github.com/bavlybibo/insideer-eye-dashboard/actions/runs/46859893406) · [Scoped acceptance and open gates](docs/readme/ENGINEERING_STATUS.md)

## Documentation

| Task | Reference |
| :--- | :--- |
| Install, configure or troubleshoot | [Onboarding](docs/readme/ONBOARDING.md) · [Team quick start](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/TEAM_QUICK_START.md) |
| Understand contracts and persistence | [Architecture and recovery](docs/readme/ARCHITECTURE.md) |
| Develop or propose a change | [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) |
| Review trust and privacy | [Security policy](SECURITY.md) |
| Use or test accessible interfaces | [Accessibility](ACCESSIBILITY.md) |
| Inspect visual evidence | [Gallery and provenance](docs/readme/VISUALS.md) |
| Follow qualification and history | [Engineering status](docs/readme/ENGINEERING_STATUS.md) |

[Windows Agent](https://github.com/bavlybibo/insideer-eye-agent) · [Backend & Dashboard](https://github.com/bavlybibo/insideer-eye-dashboard) · [Linux Agent](https://github.com/bavlybibo/insideer-eye-linux-agent) · Private internal engineering preview

# A2D5 Production Readiness Matrix

Date: 2026-10-18  
Milestone phase: Phase 0 inventory  
State: P0 QUALIFIED; INITIAL PRE-IMPLEMENTATION TRUTH PRESERVED BELOW

## Authority

This inventory starts only from the immutable A2D4 final snapshot.

| Repository | Commit | Tag |
| --- | --- | --- |
| Agent | `d910af2494f95ae70186ee3926bdf9c73a32ed53` | `snapshot-a2d4-final-2026-10-18` |
| Dashboard | `8abe8c1c7e3ff069a2140378857329869edeaf20` | `snapshot-a2d4-final-2026-10-18` |

A2D4, its tags, historical Dashboard `main`, and H13 are outside the A2D5
write boundary. This matrix is an inventory, not a production claim.

## Classification

- `PRODUCTION_READY`: source and operational proof are sufficient for the supported topology.
- `PRODUCTION_READY_WITH_CONFIG`: implementation exists and fails safely, but deployment-owned configuration or external authority is required.
- `DEVELOPMENT_ONLY`: deliberately local behavior that production must reject.
- `QUALIFICATION_ONLY`: evidence or harness behavior that is not a production runtime capability.
- `MISSING_OPERATIONAL_GUARDRAIL`: required production control or proof is absent or stale.
- `UNSUPPORTED`: the product does not currently claim the capability.

## Component Inventory

| Component | Current classification | Existing authority | Current truth / required follow-up |
| --- | --- | --- | --- |
| Dashboard runtime | `PRODUCTION_READY_WITH_CONFIG` | Pinned Node 22.16.0/npm 10.9.2; production build; strict prestart configuration validation | Requires exact production environment, PostgreSQL, TLS proxy, identity, secrets, and a fresh production-like deployment proof. |
| PostgreSQL persistence | `PRODUCTION_READY_WITH_CONFIG` | 47 ordered SQL migrations; scoped repositories; split migration/runtime/scheduler roles | Current exact snapshot has no A2D5 clean-install, upgrade, failure, or independent restore qualification. |
| Agent runtime | `PRODUCTION_READY_WITH_CONFIG` | Production security profile, durable queue/policy state, bounded reconnect/backoff, supervised shutdown, exact A2D4 native qualification | Requires production control-plane identity, mTLS material, command keys, policy authority, signed package, and target deployment configuration. |
| Agent installer/service | `PRODUCTION_READY_WITH_CONFIG` | Windows service installer, WiX/MSI source, Intune install/detect/repair path, ACL verification, automatic startup | Production signing authority is external. Fresh install/upgrade/repair/reboot lifecycle must be requalified for the A2D5 candidate; destructive uninstall on FOX is not authorized. |
| Agent device identity | `PRODUCTION_READY_WITH_CONFIG` | CNG/TPM identity model, per-device lifecycle, revocation and rotation metadata | Hardware-backed TLS private-key use is not proved by the current PEM/rustls transport. |
| Hardware-bound mTLS | `UNSUPPORTED` | Schannel/CNG direction is documented | Do not relabel TPM device identity as hardware-bound TLS. Production hardware-bound TLS needs a separate implementation and native qualification. |
| Agent control plane | `PRODUCTION_READY_WITH_CONFIG` | PostgreSQL provider, scoped enrollment/heartbeat/events/policy/commands, signed command model, mTLS-proxy mode | Real ingress CA, header stripping, authenticated backend hop, revocation, rotation, and bypass resistance remain integration gates. |
| OIDC | `PRODUCTION_READY_WITH_CONFIG` | Authorization Code + PKCE, issuer/host/algorithm/audience/nonce validation, role mapping, shadow authorization | Requires a real production IdP and callback/outage/rotation qualification. No local-auth fallback is allowed implicitly. |
| SCIM | `PRODUCTION_READY_WITH_CONFIG` | SCIM routes, SHA-256 token-digest model, scoped IAM services | Requires externally owned token provisioning/rotation/revocation and target-provider integration qualification. |
| Audit | `PRODUCTION_READY_WITH_CONFIG` | Scoped security audit records, append-only application policy, audit export and immutable-target receipt model | External immutable storage is optional until configured and is not source-proved. Backup/restore durability must be exercised. |
| Background jobs | `MISSING_OPERATIONAL_GUARDRAIL` | Dedicated scheduler role/token and scheduled runner | Readiness does not prove scheduler heartbeat, last successful run, failure state, or every critical worker. |
| Docker application image | `PRODUCTION_READY_WITH_CONFIG` | Digest-pinned Node base, locked install, multi-stage build, production-only dependencies, non-root runtime | Image-level healthcheck, read-only filesystem/capability-drop qualification, and exact-candidate image inspection remain open. |
| Bundled Docker Compose | `DEVELOPMENT_ONLY` | Loopback-bound single-node console plus local PostgreSQL and one-shot migrator | Useful for local/isolated qualification. It is not production infrastructure authority and does not provide TLS, external secrets, immutable backup storage, or HA. |
| External HA reference | `UNSUPPORTED` | Reference compose and readiness checks can observe two instances plus a real standby | No tested failover topology is supplied. A2D5 must not claim HA. |
| Migrations | `MISSING_OPERATIONAL_GUARDRAIL` | Lexically ordered files, per-file transaction, migration ledger | Runner has no explicit global/advisory migration lock. Runtime readiness still requires migration 032 rather than current migration 047. Down-migration is not generally supported. |
| Configuration validation | `MISSING_OPERATIONAL_GUARDRAIL` | Strict production validator covers origins, auth, database roles, RLS, backup, proxy trust, OIDC/SCIM and provider combinations | There is no single authoritative environment schema/classification and no bounded unknown-dangerous-input policy. Four explicit environments are not modeled. |
| Development authentication | `DEVELOPMENT_ONLY` | Local break-glass credentials and loopback allowances are explicit | Production must keep local access disabled unless separately provisioned, short-lived, reason-bound and audited. No development credential may cross environments. |
| Qualification features | `QUALIFICATION_ONLY` | Agent `qualification-lab` and `detection-efficacy-lab`; Dashboard efficacy harness token | Production artifacts/configuration must prove these features and tokens are absent or disabled. |
| Secret injection | `PRODUCTION_READY_WITH_CONFIG` | Runtime/migration env split; server-only secrets; digest-only SCIM tokens; external key-provider model | Secret ownership, rotation, revocation and recovery are distributed across docs/config and need one canonical lifecycle. |
| Certificates/signing keys | `PRODUCTION_READY_WITH_CONFIG` | CA bundle and mTLS paths; command-signing key; Authenticode/PKCS#7 scripts | Production CA, OIDC client secret, command key, proxy secret and code-signing certificate are externally owned. No trusted signing credential is present in source. |
| Telemetry storage | `PRODUCTION_READY_WITH_CONFIG` | PostgreSQL persistence, RLS/FORCE RLS classifications, bounded Agent queue, recovery services | Server-side retention is not complete for all high-volume classes and is not scheduled as one proved operational process. |
| Backup tooling | `PRODUCTION_READY_WITH_CONFIG` | Logical `pg_dump`, AES-256-GCM envelope, SHA-256, key identifier, retention, restore-test script | A2D5 has not yet proved an independently restored exact database, critical counts/relationships, current RLS, application startup, audit durability, or safe Agent reconnect. |
| Dashboard observability | `MISSING_OPERATIONAL_GUARDRAIL` | Separate `/api/health/live` and `/api/health/ready`; Platform Health and audit surfaces | Readiness covers DB role/primary/RLS/migration/instance/replica but not scheduler, migration head, backlog, ingestion, auth-provider health or critical job freshness. Degraded state is not independently modeled by the readiness contract. |
| Logging | `MISSING_OPERATIONAL_GUARDRAIL` | Correlation IDs exist in key workflows; Agent tracing and privacy-safe diagnostics exist | Dashboard logging is not governed by one structured/redacted/bounded production contract; scheduler logs are plain text. |
| Release artifact authority | `PRODUCTION_READY_WITH_CONFIG` | Agent manifest, hashes, SBOM and provenance; Dashboard locked build and hosted provenance workflow | Exact A2D5 candidate artifacts and attestations do not yet exist. Dashboard image signing/attestation destination is external. |
| Agent update/rollback | `PRODUCTION_READY_WITH_CONFIG` | Signed metadata, publisher pinning, hash checks, post-reboot verification, interrupted-update recovery, bounded rollback | Production-certificate execution and a fresh canary rollback drill remain A2D5 P1 gates. |
| Dashboard deployment rollback | `MISSING_OPERATIONAL_GUARDRAIL` | Immutable image identities and DB backup tools provide building blocks | No A2D5 deployment rollback drill or compatibility-window procedure is yet recorded. Database rollback may require forward repair or restore. |
| Dependency inventory | `PRODUCTION_READY_WITH_CONFIG` | `package-lock.json`, `Cargo.lock`, Agent SPDX generator, release workflows | Exact A2D5 SBOM/dependency/license/vulnerability records remain P1 work. Dependencies must not be mass-upgraded. |
| Capacity/failure recovery | `QUALIFICATION_ONLY` | Existing Agent soak tooling and earlier runtime qualification assets | No exact A2D5 production-like capacity, DB outage, container restart, failed migration, IdP outage, or disaster-recovery evidence exists. |

## Current Environment Truth

| Environment | Current source model | Classification | Gap |
| --- | --- | --- | --- |
| Development | Dashboard non-strict config, loopback HTTP and optional local break-glass; Agent development profile | `DEVELOPMENT_ONLY` | Needs one canonical environment contract so development allowances cannot leak. |
| Qualification/test | Feature flags, harness tokens, disposable PostgreSQL and live FOX evidence procedures | `QUALIFICATION_ONLY` | Not represented as one authoritative environment definition. |
| Staging | Can be assembled from production settings with external dependencies | `MISSING_OPERATIONAL_GUARDRAIL` | No explicit staging identity, origin, secret authority, database or allowed-feature policy. |
| Production | Strict Dashboard config and Agent production profile exist | `PRODUCTION_READY_WITH_CONFIG` | No single schema joins the two products and deployment-owned authorities; fresh production-like qualification is pending. |

## Trust Path Inventory

| Path | Current truth | Classification |
| --- | --- | --- |
| Browser to Dashboard | HTTPS origin, secure cookie and HSTS behavior are configurable; TLS terminates externally | `PRODUCTION_READY_WITH_CONFIG` |
| Reverse proxy to Dashboard | Network-boundary declaration plus rotating shared-secret authentication | `PRODUCTION_READY_WITH_CONFIG`; bypass/spoof integration proof pending |
| Dashboard to PostgreSQL | TLS-required mode and separate least-privilege roles | `PRODUCTION_READY_WITH_CONFIG`; CA/hostname verification policy needs explicit qualification |
| Agent to control plane | HTTPS, CA bundle, per-device mTLS lifecycle and signed commands | `PRODUCTION_READY_WITH_CONFIG`; ingress integration proof pending |
| Dashboard to OIDC discovery/JWKS | HTTPS, exact-host allowlist and verifier constraints | `PRODUCTION_READY_WITH_CONFIG`; live IdP proof pending |
| SCIM inbound | Digest-authenticated, scoped bearer model | `PRODUCTION_READY_WITH_CONFIG`; external token lifecycle pending |

## Database And Recovery Truth

- Migration application is transactional per file, but concurrent migrator exclusion is not explicit.
- Runtime and scheduler roles are separated from the owner credential; production readiness blocks superuser or BYPASSRLS runtime use.
- Current readiness checks migration 032 while the accepted schema head is migration 047.
- Scoped-table readiness proves FORCE RLS and policy presence, but must be rerun after clean install and restore.
- Backup encryption is authenticated AES-256-GCM with externally injected 32-byte key material and a key identifier.
- Existing restore testing proves archive readability and a small baseline table set; it does not yet satisfy A2D5 recovery acceptance.
- General down-migrations do not exist. Rollback truth is forward repair, compatibility window, or database restore according to the failed change.

## Data Retention Truth

Implemented deletion classes are telemetry, Agent health, integration events,
hunting runs, detection runs, support messages and visual evidence. Legal holds
block deletion, security audit cannot be deleted in place, and destructive
execution defaults off.

The current executor does not provide complete scheduled retention for every
high-volume class named by A2D5, including command/event history, incidents,
notifications, behavior/file-policy match history and all related evidence.
Authoritative audit/security retention requires an explicit external policy.

## Gap Register

| ID | Gap | Classification | Planned stage |
| --- | --- | --- | --- |
| A2D5-G01 | Four explicit environments and their allowed behaviors are not centrally modeled. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G02 | No authoritative configuration schema/inventory covers required, optional, secret, development-only and qualification-only inputs. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G03 | Production examples still advertise Agent `0.20.0-beta.3` instead of the accepted `0.20.0-beta.5`. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G04 | Runtime readiness checks migration 032 rather than schema head 047. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G05 | Readiness omits scheduler/critical-job, ingestion/backlog and authentication-provider health. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G06 | Liveness/readiness exist, but machine-readable degraded and unhealthy semantics are incomplete. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G07 | Migration execution has no explicit global advisory lock/concurrent-runner guard. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G08 | Exact A2D5 backup and independent restore acceptance has not been executed. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G09 | Restore verification does not yet prove current migration head, critical counts/relationships, RLS, app startup, audit durability and safe Agent reconnect. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G10 | Retention coverage and operational scheduling are incomplete for named high-volume data classes. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G11 | Secret lifecycle ownership is distributed and lacks one canonical provision/read/rotate/revoke/recover runbook. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G12 | Real TLS proxy, mTLS ingress and OIDC boundaries are source-qualified but not production-like integration-qualified. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G13 | PostgreSQL CA/hostname verification expectations are not explicit enough in the deployment contract. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G14 | Container hardening proof lacks image-level healthcheck, read-only/capability-drop assessment and exact runtime-content inspection. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G15 | Dashboard production logging lacks one structured, redacted and bounded contract. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G16 | Operational runbooks and deployment topology are fragmented across historical documents. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 |
| A2D5-G17 | `BUILD_REPRODUCIBILITY.md` and Pass12 hardening docs incorrectly claim `package-lock.json` is absent; `POSTGRES_QUALIFICATION.md` reports an obsolete unavailable-runtime blocker. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 documentation correction |
| A2D5-G18 | Production signing requires an external trusted certificate/managed signing authority. | `PRODUCTION_READY_WITH_CONFIG` | P1; external credential |
| A2D5-G19 | Exact-candidate SBOM, vulnerability, license and image findings are not recorded. | `QUALIFICATION_ONLY` until executed | P1 |
| A2D5-G20 | Dashboard/Agent rollback, mixed-version deployment and unsupported-combination behavior are not requalified for A2D5. | `QUALIFICATION_ONLY` until executed | P1 |
| A2D5-G21 | Exact-candidate capacity/soak and failure-injection evidence is absent. | `QUALIFICATION_ONLY` until executed | P1 |
| A2D5-G22 | A2D5 disaster-recovery drills and recovery-time observations are absent. | `QUALIFICATION_ONLY` until executed | P1 |
| A2D5-G23 | No fresh isolated production-like deployment has completed the deploy/verify/backup/destroy/restore/verify lifecycle. | `MISSING_OPERATIONAL_GUARDRAIL` | P0 acceptance |

## P0 Boundary

P0 may close only the minimum operational gaps needed for an honest single-node
production-candidate topology: explicit environment/configuration authority,
fail-closed configuration, TLS/secret ownership, current migration readiness,
safe migration serialization, truthful health, retention bounds, hardened
container/deployment configuration, usable runbooks, and an independent
production-like backup/restore qualification.

P0 must not add product features, new providers, IAM-C.1, new file provenance,
HA claims, hardware-bound TLS claims, or production signing credentials. P1
does not begin without an explicit user continuation after the P0 report.

## P0 Closure Readback

The initial inventory above was committed before implementation at
`c67af6c343cff9530b70ebfbfb670e6db0ba9d66`. P0 then closed the minimum
single-node operational guardrails without changing the accepted Agent source,
product workflows, IAM-C.1, H13, `main`, or the A2D4 snapshot.

| Gaps | P0 result | Evidence |
| --- | --- | --- |
| G01-G02 | `CLOSED` | Four-profile environment contract, classified configuration authority, and unknown dangerous-input rejection. |
| G03-G04 | `CLOSED` | Current Agent baseline is `0.20.0-beta.5`; readiness and restore authority use migration 047. |
| G05-G06 | `CLOSED` | Scheduler heartbeat, telemetry recovery backlog, auth authority, and distinct ready/degraded/unhealthy semantics. |
| G07 | `CLOSED` | PostgreSQL advisory migration lock and schema-head count validation. |
| G08-G09 | `CLOSED FOR P0` | Authenticated encrypted backup, independent restore, counts/relationships/RLS checks, and separate application plus scheduler startup against the restored database. No live Agent was repointed. |
| G10-G11 | `CLOSED FOR P0` | Existing bounded retention classes and authoritative-record exceptions are documented; external scheduling, key custody, rotation, revocation, and recovery ownership are explicit. |
| G12-G13 | `CLOSED WITH EXTERNAL CONFIG` | Staging/production require HTTPS and PostgreSQL `verify-full`; real DNS, CA, ingress, IdP, and mTLS integration remain deployment-owned. |
| G14-G15 | `CLOSED` | Pinned images, non-root runtime, dropped capabilities, no-new-privileges, bounded process counts, health/signal contracts, and structured redacted logging. |
| G16-G17 | `CLOSED` | Canonical P0 deployment/security/recovery/runbooks created and stale operational docs corrected. |
| G18-G22 | `P1 NOT STARTED` | Signing, exact-candidate supply chain, rollback/mixed version, capacity/failure injection, and disaster recovery require explicit continuation. |
| G23 | `CLOSED` | Fresh isolated qualification deployment completed role bootstrap, 47 migrations, grants, readiness, backup, restore, RLS verification, and restored-application startup. |

P0 supports an honest production-candidate configuration boundary, not a
production release or deployment. External production authorities and every P1
gate remain unqualified.

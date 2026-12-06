## 0.63.3-r13.6-behavior-intelligence-preview (unreleased)

- Add opt-in scoped end-of-day behavior aggregation, frozen XGBoost CPU worker contract, lease-based result persistence and analyst-review workspace. Model activation remains disabled by default and requires separate authorization.
- Preserve missing coverage, actual user attribution, cold history, model identity and explicit development-validation uncertainty.
- Enforce Windows-only endpoint maintenance restrictions in Backend and UI; render negative authorization/activity states accurately.
- Add migration 047 (48 total), immutable evidence/review records and minimal scheduler routing grants. Native migration, model inference and simultaneous Windows/Linux acceptance remain pending.

## Revision 2 — fail-closed bootstrap verification

Hosted CI identified that the earlier removal of duplicated setup SQL also removed role/scheduler privilege read-back checks. The canonical bootstrap now verifies all three native role contracts and scheduler table/routing privileges before COMMIT; any mismatch or malformed observation rolls back. Audit checks follow the delegated canonical implementation instead of requiring duplicate inline SQL. Grant SQL, migrations, RLS and command-result production contracts are unchanged.

24 focused bootstrap tests and the complete source-quality chain pass. Thirteen adverse-readback cases fail against the original implementation. These use a recording SQL transport, not native database execution. Fresh native provisioning acceptance remains NOT_EXECUTED. Revision1 is preserved but superseded for fresh bootstrap.

## Windows Development Preview — 2026-12-01

Reviewed durable-result, installation/bootstrap and command-UI corrections are delivered as an unsigned private engineering pre-release. Native service, fresh provisioning, clean-machine and independent historical action-effect gates remain open. See docs/development-preview/RELEASE_NOTES.md and the version-specific Release for exact committed source and assets.

## Pass13 — Detection efficacy

- Added FORCE-RLS `detection_efficacy_runs` persistence for hash-bound ATT&CK efficacy reports.
- Added dedicated harness authentication and bounded internal ingestion for synthetic/live/mixed evidence classes.
- Added Detection Engineering Efficacy UI with attack recall, technique coverage, benign specificity, false-positive rate, analytic p95 latency and explicit measured gaps.
- Preserved the Pass12 `package-lock.json` reproducibility blocker rather than weakening `npm ci`.

## Pass12 — Production hardening

- Added privacy-safe diagnostics with pre-package secret scanning and content hashes.
- Added hosted CI provenance / artifact-attestation policy and immutable release evidence.
- Formalized managed signing, hardware-bound transport, and PPL/ELAM decisions without overstating implementation status.

# Changelog

## Pass10 P2.1 — RC15 Connected Experience

- Mirrored the Agent Contract Authority 1.3 snapshot and exact authority bundle hash.
- Added `support-delta-v2` with scoped monotonic change pointers, snapshot-before-rebase continuity, bounded hydration and `support-wait-v1` fallback.
- Added a durable per-Agent high watermark so retention cleanup cannot erase cursor-continuity truth.
- Added migration 039 with pointer-only Support change logging, bootstrap pointers, FORCE RLS and full-scope trigger lookups.
- Added `authority-bound-v1` heartbeat receipts and independent request/correlation IDs.
- Split Agent Support synchronization from Support mutation service to keep one read/long-poll authority.
- Added strict Connected Experience schemas, cursor regression tests and a 53-check P2.1 source/contract audit.
- Repaired two stale baseline validators discovered by the full Agent↔Dashboard audit without changing product behavior.

## 0.63.3-r13.5-product-language-states

- Reworked Overview into an operator-first landing page with active alerts, incidents, Support attention and fleet availability before secondary geography.
- Added shared workspace priority/section primitives and applied them across Enterprise Platform, Platform Health, Endpoint Control, Support, Analytics and Incidents.
- Removed user-facing release-closure, GA/P2 harness and Agent release-note prose from the polished operational workspaces.
- Simplified Enterprise Platform semantic state, Support queue density, Analytics investigation pivots and contextual Incident canvas actions.
- Added a 21-check R13.4 source audit and four unit regressions for workspace hierarchy/copy boundaries.

## 0.63.3-r13.3-design-responsive-accessibility

- R13.2 consolidates 104 CSS sources into one canonical design-system source plus the global entrypoint.
- Removes product CSS `!important` usage and explicit 9–11px typography while unifying spacing, radius, typography and shadow tokens.
- R13.3 moves native table markup behind the responsive DataTable primitive and migrates operational workspaces to it.
- Adds global focus-visible/reduced-motion contracts and makes the geographic reference globe keyboard-operable, offscreen-aware and truthful about decorative land dots.

## 0.63.3-r13.1-shell-navigation

- Added a dedicated EmployeeShell that bypasses operator shell/provider state and exposes only employee-authorized navigation.
- Registered `/profile` under the canonical `My workspace` product area to remove the Command-context fallback.
- Added role-aware operator navigation ordering and role-specific command-search copy.
- Simplified the operator sidebar by removing Recent Focus duplication and the redundant Command-K footer hint.
- Made User Menu settings visibility permission-aware and simplified employee profile copy/scope exposure.
- Added R13.1 source and unit regression gates for shell/navigation boundaries.

## 0.63.3-r12-production-runtime-closure

- Added evidence-backed `/api/health/live` and `/api/health/ready` endpoints.
- Added migration 032 and DB-backed Dashboard instance heartbeats for HA truth.
- Split DB-owner migration credentials from least-privilege runtime/scheduler environments.
- Added bounded PostgreSQL pools, statement/lock/idle-transaction timeouts, connection lifetime and optional replica client.
- Hardened OIDC discovery/provider trust, PKCE/signing/client-auth policy, and constant-time callback state comparison.
- Hardened trusted-proxy forwarding with an authenticated shared-secret boundary.
- Rewired Platform Health and Enterprise Platform to runtime evidence.
- Unified production helper images on the pinned Node 22.16.0 digest and made release verification fail closed without a committed lockfile.

## 0.63.3-r11-persistence-normalization

- Reduced direct Postgres service coupling from 55 to 48 by introducing repository boundaries for registration requests, support realtime/governance, identity links, operational alerts, SOC incident context and Detection Rules.
- Added neutral persistence mappers under `src/persistence/`; repositories no longer import the service layer.
- Detection Rule and Incident read paths now reconstruct operational state from normalized columns instead of trusting JSON snapshots.
- Added migration 031 compatibility backfills and drift-guard constraints for Support, Detection and Incident normalized projections.
- Added R11 persistence audit plus executable stale-JSON normalization regression tests.


## 0.63.3-r10-reproducible-builds

- Added R10 reproducible-build policy around Node 22.16.0 and npm 10.9.2.
- Added exact Biome 2.5.10 development tooling, lint/format scripts, and an R10 source/repro audit.
- Added immutable-SHA GitHub Actions jobs for source quality, PostgreSQL RLS integration, and local Playwright E2E.
- Removed `npm install` fallbacks from setup/Docker paths; normal builds require a reviewed committed `package-lock.json`.
- Split Docker database migration into a one-shot `migrator` target; the runtime image no longer migrates on startup.
- Pinned Docker Node 22.16.0 base by digest and aligned local/CI/Docker Node/npm versions.

## 0.63.3-r9-testing-foundation

- Added executable Node 22 unit tests against production TypeScript for Support SLA/lifecycle, Remote Support state transitions, Agent employee-safe projection and OIDC MFA assurance.
- Added PostgreSQL integration tests for NOBYPASSRLS runtime posture, tenant/org/environment isolation, FORCE-RLS tables, OIDC exact-state bootstrap and Remote Support database invariants.
- Added Playwright E2E foundation for unauthenticated fail-closed boundaries, login/open-redirect behavior, isolated break-glass sign-in and authenticated Support/realtime workspace verification.
- Added destructive-target guardrails: integration DB names must contain `test`; browser E2E refuses non-local targets unless explicitly allowed.
- Added `docs/TESTING.md`, Playwright config, R9 regression audit, and retained the complete R1-R8/A1/A2/A4 chain.

## 0.63.3-r8-dashboard-architecture-cleanup

- Removed all four known TypeScript circular dependency components by extracting stable graph, incident-action, policy-authoring and decision contracts.
- Partitioned insider-risk response workflow into focused request/transition/provider-result/verification modules behind the stable service facade.
- Partitioned Network domain contracts and Endpoint Intelligence helpers into focused modules without changing public import paths.
- Moved Agent policy persistence/version override SQL behind `src/repositories/soc/policy.repository.ts`, reducing direct Postgres access in the service layer.
- Removed the retired, unreferenced `src/types/dashboard.ts` type island.
- Added the R8 architecture audit: zero dependency cycles, bounded direct-DB service debt, bounded 350+ line hotspots, and required focused module boundaries.
- Retained R1–R7, A1/A2/A4 behavior and external Agent 0.20.0-beta.3 compatibility.

## 0.63.3-a4-windows-enrollment

- Dashboard remains Agent-source-free after A1.
- Current external Windows baseline: Agent 0.20.0-beta.3.
- Enrollment bootstrap now targets the helper installed by the signed MSI, not a developer source launcher/Cargo workflow.
- One-time enrollment tokens remain shown once and are passed as SecureString to the installed helper.

# Changelog

## Pass10 P2.1 — RC15 Connected Experience

- Mirrored the Agent Contract Authority 1.3 snapshot and exact authority bundle hash.
- Added `support-delta-v2` with scoped monotonic change pointers, snapshot-before-rebase continuity, bounded hydration and `support-wait-v1` fallback.
- Added a durable per-Agent high watermark so retention cleanup cannot erase cursor-continuity truth.
- Added migration 039 with pointer-only Support change logging, bootstrap pointers, FORCE RLS and full-scope trigger lookups.
- Added `authority-bound-v1` heartbeat receipts and independent request/correlation IDs.
- Split Agent Support synchronization from Support mutation service to keep one read/long-poll authority.
- Added strict Connected Experience schemas, cursor regression tests and a 53-check P2.1 source/contract audit.
- Repaired two stale baseline validators discovered by the full Agent↔Dashboard audit without changing product behavior.

## 0.63.3-a2-agent020-compatibility

- Fully separated the Windows Agent product from the Dashboard source tree.
- Removed `native-agent/` Rust/Cargo implementation and root Agent build/connect/setup launchers from Dashboard releases.
- Added machine-readable `contracts/agent/` boundary/compatibility manifests for the external Agent API.
- Converted legacy Agent 0.9.1 regression checks to API/database contract compatibility checks with no bundled endpoint source dependency.
- Added an A1 release gate that rejects Rust/Cargo Agent implementation, MSI/EXE endpoint artifacts and Agent build/install scripts in Dashboard releases.
- Preserved cumulative R1-R7 Dashboard behavior and all historical database migrations.

## 0.63.3 R7 — Professional Support Service Desk

- Added normalized Support assignment by team and eligible IAM technician, including explicit unassigned team queues.
- Added first-response and resolution SLA clocks with priority targets and pause/resume while waiting on the employee.
- Added private technician notes in a dedicated FORCE-RLS table that is never synchronized to the Agent or employee conversation.
- Added append-only Support ownership/lifecycle history, resolution code/summary, governed reopen, escalation and close-after-resolve semantics.
- Added Service Desk queue metrics/filters for unassigned work and SLA risk/breach, plus scoped assignee/collaboration reads.
- Added Migration 030 and an R7 regression audit while retaining the cumulative R1-R6 closure chain.

## 0.63.3 R6 — Granular Remote RBAC + Step-up Authentication

- Split attended Remote Support into View, Control, Elevation, typed IT-action and End permissions.
- Reduced built-in SOC remote authority to View only; IT Operator no longer receives JIT elevation authority.
- Added OIDC AMR/ACR/auth_time assurance capture and fresh MFA step-up for Control, Elevation and typed IT actions.
- Added purpose-specific freshness windows, OIDC session rotation after step-up, and fail-closed handling for break-glass/local sessions.
- Added migration 029 and an R6 regression audit while retaining the complete R1-R5 chain.


## 0.63.3-r5-remote-support-state-machine — 2026-08-28

- Centralized operator/employee attended-support authorization transitions in a pure remote-support state machine.
- Serialized session authorization changes with PostgreSQL row locks and added ticket locks around session creation and ticket closure.
- Added Migration 028 with a monotonic `transition_revision` and a scoped partial-unique invariant allowing only one non-terminal remote session per support ticket.
- Made duplicate end/consent/upgrade retries idempotent so transport retries do not duplicate session audit chronology.
- Preserved paused state when an employee approves Control or JIT elevation; authorization approval no longer resumes a paused session implicitly.
- Serialized provider event delivery and live-frame writes against session end, preventing frame/input state from being recreated after terminal revocation.
- Added a 25-check R5 regression audit while retaining the complete R1-R4 quality chain.

## 0.63.3-r4-support-realtime — 2026-08-28

- Added durable tenant-scoped Support realtime event pointers with seven-day replay and FORCE RLS.
- Added SSE Support event streaming with cursor replay, heartbeat, bounded reconnect lifecycle and visible connection state.
- Added client-side visibility pause/resume and targeted queue/detail refresh without full-page reloads.
- Excluded high-frequency remote input events and support message bodies from realtime event storage.
- Added Migration 027 and a dedicated R4 regression audit.

## 0.63.3-r3-support-query-refactor — 2026-08-27

- Replaced tenant-wide Support workspace reads with a dedicated RLS-scoped read model.
- Added stable keyset pagination for the ticket queue and independent lazy pagination for conversation history.
- Removed full user-directory loading from the Support page; queue/detail reads now join only the scoped IAM identity required for each ticket.
- Made normalized support columns authoritative on reads while retaining JSON snapshots only for optional enrichment/backward compatibility.
- Reworked User 360 support lookup to query matching tickets directly instead of loading and filtering the whole tenant workspace.
- Added Migration 026 support query/search indexes and a dedicated R3 regression gate.
- Retained R1 session freshness and R2 multi-tenant Auth/Registration RLS in the cumulative source package.

## 0.63.3-r2-multitenant-auth — 2026-08-27

- Added hostname-allowlisted tenant authentication routing with fixed tenant/org/environment scope.
- Added per-tenant OIDC connection selection without storing provider secrets in the routing registry.
- Added exact OIDC state-hash callback bootstrap so tenant scope comes from the persisted transaction rather than request parameters.
- Scoped break-glass accounts and auth/registration throttling to the resolved tenant.
- Converted registration requests from deployment-global rows to tenant/org/environment FORCE-RLS with scoped unique email identity.
- Added Migration 025 and a dedicated R2 regression gate.

## 0.63.3-r1-session-freshness — 2026-08-27

- Added a separate IAM `authz_version` that increments only when authorization-sensitive identity state (`active` or `role`) changes.
- Bound every newly created session to the authoritative IAM authorization revision and made session verification fail closed when that revision changes, the IAM identity disappears, or the identity becomes inactive.
- Added same-transaction revocation of existing sessions when SCIM/IAM deactivates a user or changes their role.
- Added explicit sliding idle expiry, throttled `lastSeenAt` updates, absolute-expiry caps, and configurable normal/remembered idle policy.
- Kept break-glass sessions non-remembered and bounded their idle window to at most ten minutes.
- Added Migration 024; pre-R1 sessions are deliberately revoked during migration because their authorization freshness cannot be proven.
- Updated session governance and Enterprise Platform session counts to use canonical freshness columns.
- Added an 18-check R1 regression audit and retained the complete cumulative quality chain.



## 0.63.2-support-auth-professional-hardening — 2026-08-27

- Rebuilt Support as a case-first workspace with a dedicated priority queue, conversation surface, identity/case context and a larger consent-bound Remote Support workspace.
- Tightened attended-support state integrity: duplicate active sessions are rejected and support requests cannot be closed while a remote session is active.
- Added provider-truth UX, bounded live-frame refresh, capability-gated input, explicit disruptive-action confirmation and meaningful action-reason requirements.
- Reworked sign-in so enterprise SSO is the primary path and local break-glass is an isolated, non-remembered emergency path with a required audited reason and safe internal return routing.
- Replaced placeholder password/MFA screens with truthful identity-provider recovery guidance; no local workforce password-reset or fake MFA challenge was introduced.
- Upgraded access requests into a governed registration lifecycle with bounded validation, anti-enumeration responses, hashed rate-limiting keys and users.manage-protected review/reject/fulfil/reopen actions.
- Added Migration 023 for registration lifecycle metadata/indexes and Support queue indexing, regenerated OpenAPI to 178 paths / 212 operations, and retained the cumulative 0.56.1–0.63.2 quality gates.
- Split auth governance CSS ownership and added a 20-check Auth + Support hardening regression audit.


## 0.63.2 — Agent 0.19.1 Dashboard Integration

- Integrated external Native Agent `0.20.0-beta.1` without replacing the retained 0.9.1 compatibility source.
- Added explicit capability support for adaptive sensor control, fleet performance, device/app health, Endpoint Operations, typed self-healing, patch/software provider contracts and policy-triggered evidence snapshots.
- Added Migration 021 for fleet performance, endpoint-operations reports/actions, bounded evidence snapshots, Local Technician Mode and native attended-support provider transport, all new customer data under FORCE RLS.
- Added consent-bound native attended-support latest-frame/input/typed IT-action transport and fail-closed signed technician grants.
- Preserved privacy and execution truth: no generic shell; visual evidence is policy-triggered and bounded; patch/software `verified`/`completed` requires provider attestation.

## 0.63.1-enterprise-ga-hardening — 2026-08-10

- Removed dormant generic AI/workflow/job/approval-management API routes, schemas, module manifests, permissions, feature flags and stale styles/docs; retained only the active governed response approval request/review controls.
- Fixed `/integrations` route shadowing so the live Open Data Fabric workspace is reachable, and redirected legacy `/vulnerabilities/*` to `/soc/exposure`.
- Canonicalized Platform Health as the readiness/operations workspace; `/ga-readiness` remains only as a compatibility redirect and the old public GA readiness API was removed.
- Simplified external provider configuration to active identity/device `disabled | api` modes plus PostgreSQL Agent/Data Fabric boundaries; legacy `mock` values migrate to `disabled`.
- Canonicalized scheduled work on `PLATFORM_SCHEDULER_TOKEN`; the historical hunt token is compatibility-only and no longer emitted by new deployments or formal runtime configuration.
- Removed duplicate/stale API metadata and validation schemas, refreshed OpenAPI to the active route surface, and tightened source/documentation hygiene.
- Added an Enterprise GA hardening audit covering dormant surfaces, route-shadow detection, provider/scheduler configuration, OpenAPI parity and release/source hygiene.
- Retained the complete 0.63 Enterprise Security Closure database/RLS, backup/restore, service-account, retention/legal-hold, audit-export and topology truth boundaries without a new migration.

## 0.63.0-enterprise-security-closure — 2026-08-10

- Added authoritative live-schema tenancy classification for every PostgreSQL base table (`global`, `tenant`, `organization`, `environment`) and applied ENABLE/FORCE RLS to every scoped operational table, including telemetry, Agent control and historical SOC data.
- Added exact bootstrap RLS policies for Agent enrollment/credentials and service-account key lookup so pre-scope authentication remains narrow rather than globally readable.
- Split database privileges into `insideer_runtime` (NOBYPASSRLS) and `insideer_scheduler` (BYPASSRLS routing-only); cross-scope workers have SELECT/UPDATE only on four payload-minimal routing indexes and re-enter exact runtime RLS scope before reading protected content.
- Added encrypted backup archives using streaming AES-256-GCM with key ID, authenticated decryption, plaintext/ciphertext SHA-256 evidence, partial-output cleanup on authentication failure and transient plaintext cleanup.
- Added short-lived dual-control production-restore authorization accepted only for a verified encrypted backup receipt and bound to the exact ciphertext SHA-256 and target database; requester and approver must differ.
- Added bounded read-only API service accounts with one-time tokens, digest-only credential storage, expiry, rotation and explicit permission allowlist.
- Added administrative session revocation plus short-lived, reason-required, non-remembered break-glass sessions.
- Added governed retention policies and legal holds; destructive retention remains deployment-disabled by default and security audit chronology remains application-append-only.
- Added tamper-evident audit hash-chain exports while keeping external immutable-storage attestation separate from local hashing/configuration.
- Added truthful deployment topology posture: bundled Compose is always shown as Single-node; external HA evidence requires explicit topology, multiple application instances, a read path, observed replication and an operator topology reference.
- Added explicit at-rest/KMS strategy posture without pretending the application can prove host or managed-database disk encryption.

## 0.62.0-open-data-fabric-integrations — 2026-08-10

- Added governed Open Data Fabric connectors for Entra, Microsoft 365, Okta, Google Workspace, DNS/firewall/proxy/syslog/webhook, vulnerability providers, ServiceNow, Jira and SIEM export.
- Added OCSF-aligned canonical security-event storage and Hunting `ThirdPartyEvents` access without rewriting endpoint telemetry.
- Added authenticated inbound push, bounded polling, secret references/digests, deterministic event de-duplication and delivery receipts.
- Added a minimal leased integration scheduler index while keeping connector content under FORCE RLS.
- Added explicit OpenTelemetry platform-observability posture while keeping OCSF security data semantically and operationally separate.
- Added repository/audit gates for connector truth, raw-payload minimization, scheduler safety and egress governance.

## 0.61.0-exposure-remediation — 2026-08-10

- Cleaned historical root release reports, validation snapshots and release-specific verifier scripts before feature work; retained one generic verifier and the cumulative changelog, with a repository-hygiene regression gate.
- Added CISA KEV signal-health semantics so provider failure/stale data cannot silently become a negative exploitation claim.
- Added FIRST EPSS public-API enrichment with bounded batching, probability/percentile separation, cache freshness and unavailable/stale/not-scored truth.
- Added contextual exposure prioritization across exploitation evidence, EPSS probability, explicit business criticality, observed reachability and compensating controls; applicability is a hard gate and patch availability remains separate actionability.
- Added governed CVE remediation objectives with owner, due date, bounded maintenance window, control posture, expiring deferral/risk acceptance and Who/What/Why/Evidence/When activity.
- Linked exposure objectives to the existing 0.60 patch campaign model instead of creating a duplicate executor; campaign wave start/retry now enforce the approved maintenance window.
- Added fresh-evidence verification: a CVE objective cannot be verified while any applicable endpoint remains, while a linked campaign is incomplete, or while originally affected endpoints lack fresh post-remediation assessments.
- Added migration 018 with FORCE-RLS exposure objective/activity tables and additive campaign linkage/governance fields.
- Rebuilt `/soc/exposure` as an Exposure → Remediation workspace while retaining Entity Graph as evidence context and preserving `exposure_candidate ≠ exploitation`.

## 0.60.0-endpoint-remediation-patch-management — 2026-08-10

- Rebuilt `/updates` as an Endpoint Remediation workspace covering trusted catalog, exact inventory applicability, risk/criticality, approval, staged waves, retries, reboot handling, verification, rollback and exceptions.
- Added deterministic cumulative rollout rings: Canary 1%, Pilot 10%, Broad 50%, Production 100%; explicit Tier 0/Tier 1 assets are assigned to Production instead of early experiment rings.
- Added trusted Windows quality, Windows feature and third-party patch metadata with exact affected versions and SHA-256 pinning for remotely fetched packages; no product-name/semver guessing or arbitrary installer execution.
- Added provider-neutral patch/JIT execution adapter with digest-only bearer configuration, minimal leased cross-scope work index and exact FORCE-RLS re-entry before protected payload reads.
- Kept provider execution receipts separate from remediation success; default verification requires later exact software-inventory evidence for the target version.
- Added bounded retry, reboot, rollback and exception governance, including expiring deferrals and compensating controls for risk acceptance.
- Added Endpoint Privilege Management to Policies with exact hash/publisher/package targets, <=60-minute JIT elevation, approval separation, expiry and provider enforcement receipts; no permanent local administrator or wildcard arbitrary elevation.
- Added migration 017 with nine scope-bound FORCE-RLS remediation/privilege content tables plus a payload-free provider discovery index.
- Added `remediation.view/manage/approve` and `privilege.view/manage/approve` RBAC separation.
- Removed the obsolete Update Rings workspace rather than retaining duplicate patch-management UI.
- Preserved 0.59 case/evidence, 0.58 detection engineering, Agent command-trust/capability, IAM, support, privacy and PostgreSQL-history boundaries.

## 0.59.0-incident-case-evidence-management — 2026-08-10

- Added a canonical case layer over retained incidents with Detection → Incident → Investigation → Decision → Response → Recovery → Closure lifecycle.
- Added accountable owner, collaborators, comments, analyst notes, evidence bookmarks, decision register, containment state, related-case lineage, merge/split, closure reason, false-positive classification, root cause and SLA evidence.
- Added immutable decision records that retain Who / What / Why / Evidence / When and optional response-action references.
- Added optimistic case-version concurrency and row locking for material case changes.
- Added evidence-bound severity, phase, containment, merge, split and closure workflows; comments/notes remain human context and never become source evidence.
- Added non-destructive merge/split semantics that preserve source incidents/evidence and retain explicit case lineage.
- Added severity-based SLA deadlines that keep the original investigation clock through severity changes, merge and split.
- Added migration 016 with eight scope-bound FORCE-RLS case tables and backfill of existing incidents without deleting operational history.
- Added first-class Case view to the Incident Workbench while preserving Story / Timeline / Graph / Events and legacy 1–4 investigation shortcuts.
- Removed duplicate direct lifecycle buttons from the incident context rail so case management is the single lifecycle authority.
- Retained 0.58 Detection Engineering, 0.56.1 Product Closure, Agent 0.14.5 support, IAM, Graph, P0/P1/P2 and all governed-response/privacy boundaries.

## 0.58.0-detection-engineering-hunt-to-rule — 2026-08-10

- Rebuilt SOC Hunting as an analyst Detection Engineering workspace: bounded query editor → inspected results/entity pivots → saved hunt → draft custom detection.
- Added versioned custom detection rules with explicit Draft / Validated / Testing / Enabled / Disabled / Deprecated lifecycle and server-enforced transitions.
- Added current-version validation/backtest gates, seven-day backtesting, threshold/exceptions, persistent dedup/suppression, MITRE/entity/evidence mapping and a hard per-run alert safety cap.
- Added operational rule health (`healthy`, `no_data`, `query_failing`, `excessive_volume`, `never_triggered`) with last run/match/duration/error evidence.
- Added optimistic rule-version conflict protection; material logic changes create immutable versions and invalidate stale validation/backtest evidence.
- Added persistent scheduled execution with a minimal scheduler discovery index, expiring execution leases, `FOR UPDATE SKIP LOCKED`, exact-scope FORCE-RLS re-entry and mid-run version/disable cancellation checks.
- Added migration 015 with FORCE RLS on rule/version/backtest/run/emission data. Scheduler metadata intentionally contains no query, exception or evidence content.
- Rule-generated alerts retain stable rule/group identity, version-specific suppression state, evidence provenance and MITRE context; the engine never auto-executes endpoint response actions.
- Preserved the 0.56.1 Product Closure truth/capability/API boundaries and the 0.56 Agent 0.14.5 integration.

## 0.56.1-product-closure-cleanup — 2026-08-10

- Consolidated workspace navigation and operational UI semantics.
- Added explicit data-availability truth states so zero observed data is not confused with unconfigured, unavailable, permission-denied or uncollected evidence.
- Replaced Agent-version-gated endpoint actions with explicit capability negotiation and server-side command capability enforcement.
- Centralized compatibility API deprecation/sunset metadata and removed active product-source references to the legacy Agent 0.9.1 release number.
- Closed major zero-state, overflow, focus and Enterprise Platform visual-consistency gaps without adding a database migration.

## 0.56.0-unified-endpoint-identity-support — 2026-08-10

- Connected Enterprise IAM Dashboard 0.55 to Native Agent 0.14.5 with registry/realtime/schema-1.1/P0-P3/receipt compatibility while retaining Agent 0.9.1 and telemetry-v2 contracts.
- Added a one-time enrollment command for the external Agent 0.14.5 (`START-STANDALONE-AGENT.ps1 -Mode Connected`); the bundled 0.9.1 connector remains explicit legacy compatibility only.
- Replaced the old IAM-or-endpoint directory switch with a unified identity-link model: IAM remains authoritative and unmatched endpoint identities remain explicit observations.
- Added Unified User 360 across devices, Agent sessions, endpoint activity, detections, incidents, response, support and attended support.
- Added Secure Support APIs/workspace with monotonic sent/delivered/displayed/acknowledged/replied receipts and dedicated support-content storage.
- Added attended View-only → Control → JIT orchestration with verified technician identity, employee consent, provider-truth separation and audit transcript.
- Added optional Ed25519 command signing at delivery with device audience, nonce and issue time; trust root provisioning remains out-of-band.
- Added identity pivots to Devices, Applications, Network, Detections and Incidents; Incident → Support sends no message automatically.
- Added an audited Device-page explicit identity-link workflow for `users.manage` operators when a real endpoint identity cannot be uniquely matched to the canonical IAM username; the API only permits already-observed endpoint/device pairs.
- Added migration 014 for scoped identity links/support/session state with FORCE RLS.
- Preserved all privacy, typed-command, response-approval, P0/P1/P2, UX, Graph, IAM, backup/restore and PostgreSQL-volume boundaries.

## 0.55.0-enterprise-iam-platform — 2026-08-10

- Implemented OIDC Authorization Code + PKCE SSO with discovery/JWKS validation, state/nonce, issuer/audience/authorized-party/expiry checks and explicit group-to-role mapping.
- Made local password authentication explicit break-glass access and removed obsolete demo-identity UI/CSS remnants.
- Added canonical tenant-scoped IAM users/groups and SCIM 2.0 Users/Groups provisioning with PATCH, deprovisioning, discovery, filters, ETags and digest-only bearer configuration.
- Added lifecycle authority rules so SCIM-disabled users cannot be reactivated by OIDC login and OIDC cannot auto-link to break-glass identities.
- Added migration 013 with FORCE RLS for IAM, OIDC transaction, session and security-audit data.
- Separated the owner/migration database URL from a dedicated non-superuser/NOBYPASSRLS runtime database role and added bundled role bootstrap/grants.
- Added Enterprise Platform visibility for runtime-role RLS posture, primary/standby state, streaming replicas, sync state/lag, backups and restore evidence.
- Added PostgreSQL custom-format backup, isolated test restore, staged promote restore with retained rollback database, automatic rollback attempt and explicit rollback tooling.
- Consolidated 0.55 checks into the maintained audit chain rather than increasing script sprawl.
- Preserved Agent 0.9.1, P0/P1/P2, 0.51 UX, 0.52 Entity Graph, existing PostgreSQL data and all response/privacy boundaries.

## 0.52.0 — Entity & Exposure Graph

- Added bounded User / Device / Process / File / IP / Domain / Software / Vulnerability graphing from normalized Agent 0.9.1 telemetry, software inventory and explicit provider exposure evidence.
- Added independent business criticality classification with Tier 0/1/2/3/Unclassified and dedicated RBAC/audit controls.
- Added attack-path analysis that targets only explicitly classified Tier 0/Tier 1 assets and keeps `observed_chain` separate from `exposure_candidate`.
- Integrated the enriched graph into Incident Workbench and Exposure while retaining the existing timeline and causality views.
- Added migration 012 for criticality state and entity-pivot indexes only; computed attack paths remain request-time evidence, not persisted facts.
- Added Entity Graph SOC navigation/workspace, path focus, time-window controls and criticality editor.
- Preserved privacy, response-command, Agent 0.9.1, P0/P1/P2 and 0.51 SOC UX boundaries; no SOAR, AI analyst or cross-platform Agent work is introduced.

## 0.51.0-soc-ux-consolidation — 2026-08-09

- Consolidated primary navigation into Command, SOC, Assets, Operations and Administration.
- Added a three-column Incident Workbench with retained queue, Story/Timeline/Graph/Events lenses, entity drawer and persistent decision/response context.
- Replaced incident action modals with a focus-trapped governed side drawer that preserves existing action APIs and safety gates.
- Rebuilt Detection Queue as an analyst table with persistent context, quick views and browser-scoped Saved Views without fabricating unsupported fields.
- Reordered Fleet Inventory to table-first operation with topology/matrix retained as secondary collapsible analysis.
- Added focused Hunting, Exposure and Updates routes over existing P1/P2 services.
- Added Comfortable, Compact and Dense shell modes plus unified status presentation taxonomy.
- Added compact SOC visual system, responsive workbench collapse and refined timeline chronology.
- Removed one obsolete unreferenced workspace back-button module after navigation consolidation.
- Added no database migration, security capability, Agent command, SOAR, AI or cross-platform runtime.

## 0.50.0-ga-readiness — 2026-08-09

- Added change-driven authenticated SSE refresh for SOC workspaces rather than interval-only UI refresh.
- Added durable saved/scheduled hunting with a token-gated Docker runner and bounded cadence.
- Added bounded CSV/JSON exports with SHA-256 receipts and audit evidence.
- Added desired update-ring assignment/drift UI without claiming unsupported remote ring mutation.
- Added PostgreSQL-backed SLO evidence, GA scale/soak receipts and failure/recovery drill receipts through additive migration 011.
- Added accessibility hardening for skip navigation, visible focus, reduced motion, forced colors, loading and error states.
- Added safe P2 host harnesses that preserve the PostgreSQL named volume and existing Agent enrollment identity.

## 0.49.0-soc-operations — 2026-08-09

- Added PostgreSQL-backed SOC Operations for fleet inventory, detection triage, incident context, governed fleet response, policy rollout tracking, exposure enrichment, hunting persistence and audit accountability.
- Added additive migration 010 with response campaigns, policy versions/rollouts, exposure caches, saved hunts/run history and fleet hunting indexes.
- Added opt-in NVD 2.0 + CISA KEV enrichment using explicit CPE only; no product-name vulnerability guessing.
- Added SOC RBAC scopes for response, hunting, exposure sync and policy rollout.
- Retained the complete P0 Agent 0.9.1 runtime gate and all existing response approval boundaries.

## 0.48.1-p0-runtime-gate — 2026-08-09

- Added live P0 readiness API and Endpoint Control P0 Gate tab.
- Added Docker/PostgreSQL/Agent runtime verifier for migration 009, Agent 0.9.1, telemetry v2, policy sync, software inventory, enterprise posture and reconnect/backlog evidence.
- Added source audit ensuring the 23 governed command contract remains intact and high-impact commands are never auto-exercised by P0 tooling.
- Preserved existing Docker project, PostgreSQL volume, enrollment identity, telemetry and command history.

# Changelog

## Pass10 P2.1 — RC15 Connected Experience

- Mirrored the Agent Contract Authority 1.3 snapshot and exact authority bundle hash.
- Added `support-delta-v2` with scoped monotonic change pointers, snapshot-before-rebase continuity, bounded hydration and `support-wait-v1` fallback.
- Added a durable per-Agent high watermark so retention cleanup cannot erase cursor-continuity truth.
- Added migration 039 with pointer-only Support change logging, bootstrap pointers, FORCE RLS and full-scope trigger lookups.
- Added `authority-bound-v1` heartbeat receipts and independent request/correlation IDs.
- Split Agent Support synchronization from Support mutation service to keep one read/long-poll authority.
- Added strict Connected Experience schemas, cursor regression tests and a 53-check P2.1 source/contract audit.
- Repaired two stale baseline validators discovered by the full Agent↔Dashboard audit without changing product behavior.


## 0.63.3-r1-session-freshness — 2026-08-27

- Added a separate IAM `authz_version` that increments only when authorization-sensitive identity state (`active` or `role`) changes.
- Bound every newly created session to the authoritative IAM authorization revision and made session verification fail closed when that revision changes, the IAM identity disappears, or the identity becomes inactive.
- Added same-transaction revocation of existing sessions when SCIM/IAM deactivates a user or changes their role.
- Added explicit sliding idle expiry, throttled `lastSeenAt` updates, absolute-expiry caps, and configurable normal/remembered idle policy.
- Kept break-glass sessions non-remembered and bounded their idle window to at most ten minutes.
- Added Migration 024; pre-R1 sessions are deliberately revoked during migration because their authorization freshness cannot be proven.
- Updated session governance and Enterprise Platform session counts to use canonical freshness columns.
- Added an 18-check R1 regression audit and retained the complete cumulative quality chain.


## 0.46.0-command-center

- Reduced repeated server work during navigation by memoizing the current session and reusing endpoint snapshots.
- Rebuilt Endpoint Control into a device-first command center with fleet selection, evidence tabs, live timeline and real Agent command feedback.
- Kept unsupported EDR/MDM containment visibly integration-gated rather than simulated.
- Differentiated Team, Policies and Audit around their own operational workflows instead of repeating the same card/table layout.
- Added a modern local dotted-canvas authentication background plus a governed, auditable registration-request flow.

## 0.45.0-focused-operations

- Focused phase-one navigation and App Router surface.
- Added local D3 wireframe dotted globe to the live Home workspace.
- Simplified Users, Analytics, Team, Profile and Settings around retained provider-backed facts.
- Removed unfinished/duplicative phase-one page surfaces and redirected legacy bookmarks.
- Added D3 and TypeScript declarations with local Natural Earth geometry.

# 0.43.0-operational-core

- Added live Alerts domain and evidence pages.
- Wired Applications, Network, Telemetry, Policies, Audit, Notifications, Search and Situation to Agent/PostgreSQL data.
- Added truthful Agent controls and disabled unsupported identity/EDR actions.
- Added persistent incident lifecycle controls and Agent-backed evidence collection.
- Removed runtime Mock imports and changed API metadata defaults to Backend Core.
- Removed production mock defaults and replaced unconfigured pages with explicit setup states.
- Added Agent helper noise suppression, alert deduplication, family caps, time decay and historical noise incident cleanup.

# Changelog

## Pass10 P2.1 — RC15 Connected Experience

- Mirrored the Agent Contract Authority 1.3 snapshot and exact authority bundle hash.
- Added `support-delta-v2` with scoped monotonic change pointers, snapshot-before-rebase continuity, bounded hydration and `support-wait-v1` fallback.
- Added a durable per-Agent high watermark so retention cleanup cannot erase cursor-continuity truth.
- Added migration 039 with pointer-only Support change logging, bootstrap pointers, FORCE RLS and full-scope trigger lookups.
- Added `authority-bound-v1` heartbeat receipts and independent request/correlation IDs.
- Split Agent Support synchronization from Support mutation service to keep one read/long-poll authority.
- Added strict Connected Experience schemas, cursor regression tests and a 53-check P2.1 source/contract audit.
- Repaired two stale baseline validators discovered by the full Agent↔Dashboard audit without changing product behavior.


## 0.63.3-r1-session-freshness — 2026-08-27

- Added a separate IAM `authz_version` that increments only when authorization-sensitive identity state (`active` or `role`) changes.
- Bound every newly created session to the authoritative IAM authorization revision and made session verification fail closed when that revision changes, the IAM identity disappears, or the identity becomes inactive.
- Added same-transaction revocation of existing sessions when SCIM/IAM deactivates a user or changes their role.
- Added explicit sliding idle expiry, throttled `lastSeenAt` updates, absolute-expiry caps, and configurable normal/remembered idle policy.
- Kept break-glass sessions non-remembered and bounded their idle window to at most ten minutes.
- Added Migration 024; pre-R1 sessions are deliberately revoked during migration because their authorization freshness cannot be proven.
- Updated session governance and Enterprise Platform session counts to use canonical freshness columns.
- Added an 18-check R1 regression audit and retained the complete cumulative quality chain.


## 0.42.0 — Live endpoint intelligence

- Streams routine privacy-safe Agent observations, not only local alert capsules.
- Builds live Users and Devices from PostgreSQL Agent telemetry and user attribution.
- Adds current applications, USB state, file operations, network destinations and alerts to identity/device details.
- Replaces endpoint demo summaries in Analytics, Risk and Incidents with provider-observed data.
- Correlates Agent alerts and source events into evidence-backed incidents.
- Reports Agent-backed Identity, Device, Policy and Governed Actions providers as live.
- Preserves the existing Compose project name, PostgreSQL volume, administrator credentials and enrolled Agent identity.

## 0.41.0 — Runtime-stable production path

- Removed documentation, CSS-size, source-shape, OpenAPI, and PowerShell audits from the Docker runtime build path. They remain available through `npm run verify:quality`.
- Production builds now block only on dependency installation, TypeScript, Next.js compilation, database migration, container health, and the dashboard health endpoint.
- Corrected local HTTP security headers: HSTS and `upgrade-insecure-requests` are emitted only for HTTPS deployments.
- Excluded documentation and generated TypeScript cache files from the production Docker context.
- Preserved the verified actor rendering, Agent schema, credential persistence, and PostgreSQL safeguards from 0.40.x.

## 0.40.3 — Core build gates

- TypeScript verification now runs with `--incremental false`, so `tsc --noEmit` cannot create `tsconfig.tsbuildinfo` inside the audited workspace.
- Docker ignores all `*.tsbuildinfo` files and removes any stale build-info file before source audits.
- Preserves the successful 0.40.2 TypeScript, documentation-context, and resilient setup fixes.

## 0.40.2 — Docker build-context and runner stabilization

- Keep `docs/` in the Docker builder context because the mandatory source audit validates current documentation and local links.
- Make the codebase audit report a clear missing-directory failure instead of crashing with a raw `ENOENT`.
- Add a release regression guard that rejects future `.dockerignore` rules which hide required documentation.
- Route merged Docker build output through `cmd.exe` on Windows PowerShell 5.1, eliminating misleading `NativeCommandError` records while preserving the actual Docker exit code.
- Retain the verified 0.40.1 actor rendering correction and all credential/database preservation safeguards.

## 0.40.1 — Governed request actor rendering

- Render governed-request owners using `ActorReference.displayName` instead of passing the object to React.
- Resolves TS2322 in `governed-actions.tsx` and the matching runtime object-child failure.
- Retains the resilient Docker runner changes from 0.40.0.

## 0.40.0 — Core Stabilized

- Corrected all source-level TypeScript contract errors found by the complete repository pass.
- Runs a complete `tsc --noEmit` gate before every Next.js production build so compiler errors are reported together.
- Corrected schema/type drift in Agent Control Plane, device details, onboarding, graph controls, operational workspaces, and domain mocks.
- Preserves `.env`, `deployment/app.env`, and PostgreSQL data after failed builds and resumes with the same administrator credentials.
- Detects orphaned PostgreSQL volumes and mismatched credential files before startup.
- Validates the full production environment before build and again inside the runtime container.
- Verifies the runtime image label and the Windows-visible `/api/health` response before marking setup complete.
- Pins the Docker Node build image and reuses the npm cache for reproducible rebuilds.
- Replaced stale release utilities and added PowerShell workflow auditing plus redacted diagnostics collection.
- Uses the short archive root `insideer-eye` to prevent Windows extraction path failures.

## 0.39.4 — Agent Schema Contract Hotfix

- Aligned Agent sensor identifiers and states with the Agent Control Plane literal unions.
- Added a typed Agent command schema, including recursive JSON-safe command results.
- Replaced the generic unknown command records in the Agent workspace API contract.
- Retained the 0.39.3 Button variant corrections.

## 0.39.3 — TypeScript Variant Hotfix

- Replaced unsupported `Button` variant `default` with the project-supported `primary` variant in the unified graph risk-path control.
- Applied the same correction to the incident investigation canvas toggle to prevent the next sequential type-check failure.
- Verified that all literal and conditional `Button` variants now resolve to `primary`, `secondary`, `ghost`, `danger`, or `outline`.

## 0.39.2 — Build Hotfix

- Corrected the `LucideIcon` type import to come from `lucide-react`.
- Replaced unsupported `StatusLabelCheck` and `StatusLabelAlert` icon imports with supported Lucide icons.
- Corrected the vulnerability metric icon mapping and synchronized visible application, Docker, setup, and OpenAPI version metadata.
- Preserved the existing Docker Compose project name so the PostgreSQL volume remains attached during the hotfix upgrade.

## 0.38.5 — Test Stable

- Treat blank optional environment variables as unset instead of invalid.
- Keep local and E2E development modes independent from PostgreSQL.
- Fix the missing `aiResponseMock` import that crashed the platform root route.
- Make `verify:local` apply Prettier before running the non-mutating verification gate.
- Add `verify:local:check` and a small Chromium smoke-test command.
- Supply an isolated E2E database placeholder while persistence remains in development mode.

## 0.38.5 — Test Stable

### Setup and test reliability

- Added `setup:local` to generate a private `.env.local` with random local-only credentials.
- Added `setup:production-env` and `.env.production.example` for explicit production configuration.
- Made strict configuration checks load `.env.production.local` and development checks load `.env.local`.
- Added placeholder detection, OIDC URL/client validation, and basic local-account JSON validation.
- Made Playwright generate and inject an isolated E2E password and matching demo server configuration automatically.
- Deferred E2E password validation until authentication is used, preventing one repeated error per discovered test file.
- Added `verify:local`, browser installation, and separate dependency-audit commands.
- Expanded the production-foundation audit to prevent regression of the new setup path.

### Validation status

- Dependency-free source audits pass with 26 production-foundation checks.
- Local and production environment generation paths were exercised; unsafe placeholder production configuration is rejected with actionable instructions.
- Full dependency-backed verification remains required on the connected machine.

## 0.38.3 — Clean Core

### Repository cleanup

- Removed historical sprint reports, duplicated validation artifacts, generated file lists, and obsolete version-specific notes.
- Reduced `docs/` from 308 files to 31 current references.
- Reduced maintained scripts from 42 to 16 and replaced the historical audit chain with current consolidated gates.
- Removed unused source modules, obsolete schema barrels, generated placeholder clients, duplicate automation client code, and local Git-hook tooling.

### Refactoring

- Split Command Center decision construction from the primary mock dataset.
- Split AI demo data into status/capabilities, templates, response/context, sessions, and governance/usage modules.
- Split domain-operation demo data into application, asset, and vulnerability modules behind the existing facade.
- Split device, network, and organization datasets by operational area.
- Extracted the incident queue table, application governance sections, audit sections, device controls, and user workspace configuration.
- Moved Digital Twin graph transformation and view-model logic out of the React workspace.
- Split observation/evidence visuals from branded state rendering and separated device inventory view configuration and CSV export from the controller.
- Split network foundation and mutation schemas while preserving the existing `network.schema` public API.
- Rewrote compressed policy, AI source, case detail, and Digital Twin JSX into readable components.
- Split the largest feature and signature CSS files into owned modules while preserving import entry points.

### Quality gates

- Added dead-module detection and local-import resolution.
- Added component, support-module, CSS-size, CSS-line, extreme-line, hidden-double-click, and arbitrary-typography guards.
- Current limits are 365 lines for React components, 380 for TypeScript support modules, 900 characters per source line, and 15 KB / 700 lines per CSS module.
- Added a release lockfile gate and kept production configuration, provider-egress, mutation-origin, rate-limit, contract, OpenAPI, and browser-project audits.

### Validation status

- Dependency-free source audits pass.
- Full install, lint, semantic typecheck, unit/integration/browser tests, production build, and dependency audit remain required on a connected machine.

## 0.38.2 — Production Foundation

- Added mutation-origin validation, PostgreSQL-backed login throttling, provider host allowlists, redirect blocking, response limits, runtime identity/device schemas, structured logging, security headers, and cross-browser Playwright projects.
- Consolidated visual primitives and removed arbitrary 13px typography utilities.

## 0.38.6-situation-premium

- Rebuilt the Situation workspace as a premium decision-intelligence cockpit.
- Added executive hero actions, Security Operating Index panel and four operational KPIs.
- Promoted the top decision into a featured dossier entry with a compact follow-on queue.
- Reworked evidence progression into a collision-free stage rail and provenance inspector.
- Improved session-change and topology summaries.
- Removed the duplicate top-level Situation breadcrumb label.
- Added source-level architecture coverage for the premium Situation experience.

## Pass11 — Fleet Lab qualification

- Added non-production fleet qualification harness for 50–100 correctness and 1k+ virtual scale.
- Added bounded backoff+jitter, command storm, reconnect, `expired_cursor` recovery, staged update-ring convergence, app-layer certificate rotation, GA evidence publishing, exact-run cleanup, and optional real-Agent observation.
- No production API bypass or Fleet-Lab route was added.

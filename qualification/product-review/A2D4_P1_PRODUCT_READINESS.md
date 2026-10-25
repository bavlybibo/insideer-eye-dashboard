# A2D4 P1 Product Readiness

Date: 2026-10-17  
Mode: truth-first, operator-first, controlled enforcement  
Main promotion: prohibited for this milestone

## State

A2D4 P1 implements the smallest governed File Policy V1 on top of the accepted P0 behavior/provenance truth. It does not change Agent collection, elevate unsupported causality, add arbitrary shell execution, start IAM-C.1, or introduce a kernel driver.

The product-wide review covers the 30 canonical registry routes, dynamic Agent Detail, and login. Fresh P1 browser work concentrated on every operator route and the changed Policies surface; unchanged employee surfaces retain the accepted scoped A2D3.2 evidence and permission boundary.

## File Policy V1

The model is tenant/organization/environment scoped and records name, description, state, preview/enforce mode, ordered conditions, action, priority, endpoint scope, operator reason, creator/updater, timestamps and immutable revision. PostgreSQL tables use row-level security with `FORCE ROW LEVEL SECURITY`.

Supported conditions:

- Authoritative: SHA-256 when emitted, file identity, MOTW ZoneId, authenticated endpoint scope.
- Observed: authorized path hash and extension.
- Correlated: removable destination and hashed USB device identity.

Unsupported conditions remain visible as truth boundaries but cannot be enabled: file open, downloaded-from-URL, exact copy, user-file causality and process-file causality.

Actions:

- Audit: persisted idempotent receipt; no endpoint mutation.
- Alert: persisted policy attention receipt; explicitly not claimed as a SOC detection alert.
- Block hash: only when exact SHA-256/MOTW evidence, Agent capability and Agent policy permit it.
- Removable read-only: only with removable evidence, capability and Agent policy.
- Automatic quarantine: unavailable because P0 file events do not expose an authorized raw path.
- Broad removable-storage denial: unavailable as an automatic File Policy V1 action.

Readiness is split into configured, matchable, provider-ready and enforcement-ready. Saved revisions are checked against live scoped Agents, telemetry state, acknowledged Agent policy, sensor capability and per-command policy. Preview evaluates recent scoped evidence without claiming an action would definitely have executed.

Verification binds a match to the exact policy revision and source event. Mutating actions require terminal Agent command receipts. Rollback is explicit: unblock the exact SHA-256 or restore removable write access. Non-mutating actions require no endpoint rollback.

## Live Qualification

FOX remained enrolled and live on Agent `0.20.0-beta.5`, heartbeat schema `1.3`.

The enabled preview policy `A2D4 P1 FOX safe preview` was scoped to FOX and matched a disposable `.a2d4p1qa` artifact. Three receipts were persisted: one create and two observed writes. The UI showed `PROVIDER_READY`, `OBSERVED` truth and preview verification with no endpoint mutation.

The unsupported-condition failure path was exercised: attempting to enable `FILE_OPEN` was rejected because the P0 provider does not observe file-open operations. Historical preview initially returned zero matches, correctly distinguished from later live ingestion.

Hash enforcement was not fabricated: ordinary filesystem events do not carry SHA-256, and no removable-media provider path was present for bounded content hashing. Removable read-only was not destructively tested without media. These are explicit `PASS_WITH_LIMITATION` outcomes, not silent success.

## Whole-Product Readiness

The route-by-route record is `A2D4_P1_PRODUCT_READINESS_MATRIX.md`.

- Navigation: one permission-aware registry drives sidebar, command palette and contextual shell.
- Home: action-oriented operating state is retained; no P1 vanity metrics added.
- Support: first-class queue, case/conversation and control/context workflow retained.
- Incidents: queue, storyline, entities, evidence, response and verification remain the reference pattern.
- Endpoint Control: live FOX digital twin exposes health, policy, sessions, behavior, USB/file evidence and governed actions.
- Agent Detail: runtime, endpoint behavior and user activity remain separated.
- User 360: bounded cross-domain context; no unsupported file-user causality claim.
- Detection Lab, Hunting, Exposure and Entity Graph: authenticated and reachable with bounded evidence semantics.
- Team and IAM: operational identity remains distinct from IAM authority; IAM-C.1 writes remain deferred.
- Employee companion: unchanged, scoped and intentionally non-SOC; accepted A2D3.2 evidence retained.
- Login: visual/error states reviewed without changing auth semantics; local break glass remains development-only.

## Interaction And Layout

Every canonical operator route rendered in the authenticated 1440 pass. Core routes were also checked at 1920; the changed policy workspace was checked at 1920, 1440, 1024 and 390. No reviewed page had document-level horizontal overflow. The File Policy queue/workspace/readiness rail becomes a single-column workflow at constrained widths.

Dark and light themes render the policy workflow and global shell correctly. Form labels, disabled states, unsupported reasons, status messages and condition truth labels remain visible. No opaque overlay or z-index blocker was observed in the reviewed workflows.

The route review found no unexplained dead control or false-authority action on core pages. A large unused area in the secondary Endpoint Privilege Management view remains P2 cosmetic and does not block P1.

## Permission And Failure QA

- File Policy reads require `policies.view`; writes require `policies.manage`.
- RLS scopes records to tenant, organization and environment.
- Enabled unsupported policy: rejected.
- Enabled policy with unavailable scoped provider: rejected.
- Enforcement without Agent capability/policy: rejected.
- Conflicting revision: optimistic revision check rejects stale updates.
- Generic or mismatched telemetry: excluded from policy evaluation.
- Employee/operator portal separation: inherited accepted RBAC evidence; administrator does not receive `employee.portal`.

## Remaining Limitations

P1 product limitations:

- File open is not observed.
- Exact source-to-destination copy is not proven.
- Browser URL/download causality is unavailable.
- File-event user and process causality are unresolved.
- Ordinary filesystem events do not provide SHA-256.
- Removable transfer enforcement was not live-qualified without removable media.
- Alert is a policy attention receipt, not a DetectionEvidenceV1/SOC alert.
- A telemetry backlog can delay receipt visibility; it does not change event or policy truth.

P2 cosmetic debt:

- Secondary Endpoint Privilege Management content underuses wide-screen space.
- Some intentionally truncated sidebar/user-menu labels have intrinsic text overflow while the document itself remains overflow-free.

## Acceptance Position

File Policy V1 truth, readiness, preview, persistence, live receipt and unsupported-condition failure paths are implemented. The accepted P0 truth remains unchanged. No source promotion to `main` is part of this milestone.

Validation completed on 2026-10-17:

- Agent source remained clean and byte-identical to accepted P0 commit `d910af2494f95ae70186ee3926bdf9c73a32ed53` (`0.20.0-beta.5`).
- Agent format, all-target/all-feature check and strict Clippy passed.
- Fresh non-elevated Windows execution passed 164/168 tests. The four environment-gated cases were two administrator ACL/symlink cases and two pre-existing ETW session conflicts; the accepted elevated 168/168 result remains authoritative for this exact unchanged source identity.
- Agent regression passed 40/40 and the P0 provider audit passed 20/20.
- Agent source/contract validation passed all 1,035 substantive checks. Its sole reported budget failure is a validator artifact: a linked-worktree `.git` control file is counted as a shipping root file; the checkout has exactly 23 non-control root files and Agent source was not changed to hide the tooling issue.
- Dashboard unit tests passed 244/244; typecheck, lint, File Policy audit 12/12, USB, navigation, design, accessibility, workspace, language-state, IAM, OpenAPI, architecture, persistence and the complete `verify:quality` chain passed.
- Dashboard production build passed on Node `22.16.0` and npm `10.9.2`.
- Docker build `insideer-eye-dashboard:a2d4-p1` passed and independently repeated lockfile, type, unit, quality and production-build gates inside the pinned Node image.
- Authenticated browser review covered every canonical operator route at 1440, core routes at 1920 and 1024, and the changed Policies workflow at 390. Dark/light review passed with zero console errors or warnings and no document-level horizontal overflow.

Result: **A2D4 P1 PASS / ACCEPTED**, with the explicitly bounded live-enforcement and fresh-elevation limitations above. P2 cosmetic debt does not block this acceptance.


# A2D6-L1 Findings and Diff Review

Evidence boundary: environment-independent implementation only. No approved
isolated database or safe live Linux environment exists. Docker must not be
started; no host identity/logind/service changes are authorized. No live claims.

## Findings

| ID | Severity | Surface / evidence | Root cause and required fix | Focused regression | Live dependency |
| --- | --- | --- | --- | --- | --- |
| L1-001 | P0 | Linux direct command creation/delivery relies on advertised flags in baseline | Explicit enrolled-platform denial before writes/delivery, including callbacks; absent platform fails closed | Actual route/service calls with in-memory repository, five commands and hostile flags; Windows controls | Auth/RLS live remains blocked |
| L1-002 | P0 | CommandChannel polls before testing provisional opt-in | Return before every transport/journal retry when fleet is read-only OR execution opt-in is false | Mock HTTP runtime cycles count every command endpoint, with both flags independently disabled | No live command execution authorized |
| L1-003 | P1 | Linux process event drops boot ID and start ticks | Preserve approved strict typed identity in existing telemetry metadata, exact decimal u64; no PID fallback for Linux | Producer serialization fixture -> canonical validator -> read model; malformed identities, reuse and boot change | Database round-trip blocked |
| L1-004 | P1 | Linux event names/file classification rejected by canonical schema | Exact producer-boundary normalization with raw metadata and explicit limitations; no schema widening or invented classification | Every normalized producer fixture validated by Dashboard; unknown names/classifications reject | Live ingest blocked |
| L1-005 | P1 | Current-process query uses entity/PID fallback and incomplete Linux projection | One shared scoped query with platform-selected exact identity key; preserve canonical lifecycle family and stable ordering | Mock SQL binding and deterministic page/filter/mixed-provider tests | PostgreSQL/RLS execution blocked |
| L1-006 | P1 | Session UI declares absence for stale/degraded empty snapshot | Shared view projection distinguishes VALID_EMPTY, STALE, DEGRADED, UNAVAILABLE, UNKNOWN and observed records | Pure read model and static UI wiring, Windows/Linux controls | Browser/live session proof blocked |
| L1-007 | P1 | Shared Agent/Endpoint copy asserts Windows SCM/WTS, USB or response support for Linux | Provider-specific wording and explicit unsupported/disabled reasons, preserving Windows-specific details | Provider-copy/render projection and command UI assertions | Browser review blocked |
| L1-008 | P1 | Shared capability projection omits software inventory and mixes unsupported sensors into health | Six Linux capabilities, explicit provider unsupported state; no command capability projection or false healthy missing sensor | Mixed capability, enrollment/heartbeat and health controls | Live fleet proof blocked |

| L1-009 | P1 | R8 architecture audit found three new files above the existing size ceiling | Extract the provider command guard, provider copy and activity type; preserve imports through a type re-export, without changing ceilings | R8 27/27, 18 hotspots, zero cycles; full 286 tests/typecheck/build | No runtime performance claim |
| L1-010 | P1 | Final compatibility review found the default Windows sensor diagram using the supported-only denominator | Keep eleven rows/count for default and explicit Windows; use supported-only denominator only for explicit Linux/mixed | Actual React static markup for default/Windows/Linux/mixed with one supported sensor | Browser visual review blocked |

Final status: L1-001 through L1-010 CLOSED_ENVIRONMENT_INDEPENDENT.
P0 found/fixed/remaining: 2/2/0. P1 found/fixed/remaining: 8/8/0.
This is implementation/static closure, not live qualification. Every live
dependency in the table remains blocked. Dashboard 286/286 tests, typecheck,
lint, quality and build passed; Rust tests passed 89 all-feature / 81 production.
Producer-to-validator/read-model contract matrix passed 17/17. External gate
records and source identities are in the dated L1 qualification packet.

## Paused Diff File-by-File

All rows are required by approved read-only L1. Authority bundle/schema versions
remain unchanged. No Windows Agent source diff exists. No unrelated cleanup was
found. The test columns describe the focused checks now executed, not live proof.

Paths are relative to Dashboard unless prefixed Linux.

| File | Class | Required purpose | Authority / Windows / persistence impact | Test required |
| --- | --- | --- | --- | --- |
| src/lib/agents/provider-profile.ts | READ MODEL | Explicit platform/six capabilities/policy applicability | No wire authority change; Windows passthrough; no schema change | Provider profile + policy |
| src/lib/agents/process-observation-identity.ts | READ MODEL | Strict approved identity union | Metadata consumer only; Windows legacy response unchanged; existing JSON | Identity precision/negative |
| src/lib/agents/capabilities.ts | BACKEND | Disable Linux operation readiness despite flags | Tightens Linux execution; retain Windows requirements; none | Hostile flags + Windows |
| src/lib/agents/config.ts | BACKEND | Separate Linux version baseline | Linux version is not compared to Windows release; none | Enrollment version control |
| src/services/agent-control-plane/command-create.service.ts | BACKEND | Deny Linux before queue | Linux denial; Windows same checks; no Linux command write | Five direct API commands |
| src/services/agent-control-plane/command.service.ts | BACKEND | Deny delivery/approval/callbacks | Linux fail closed; Windows transitions intact; no Linux executable state | Poll/approve/ack/result |
| src/services/agent-control-plane/enrollment.service.ts | BACKEND | Platform-bound capabilities and starting truth | Linux-only projection; existing record JSON | Enrollment with unavailable providers |
| src/services/agent-control-plane/heartbeat.service.ts | BACKEND | Preserve provider/capability/health truth | Strict Linux provider; Windows existing branch; existing JSON | Heartbeats and missing sensor |
| src/services/agent-control-plane/policy.service.ts | BACKEND | Mask unsupported Linux policy before receipt | No receipt protocol change; Windows unchanged; existing receipts | Policy digest/projection |
| src/services/agent-control-plane/telemetry.service.ts | BACKEND | Reject invalid Linux identity | Existing telemetry metadata extension; Windows unchanged; existing JSON | Batch validation negatives |
| src/services/endpoint-intelligence/activity.ts | READ MODEL | Read Linux exact identity and provenance | No response authority; Windows identity preserved; none | Mixed lifecycle projection |
| src/repositories/insider-risk.repository.ts | BACKEND | Optional internal query platform selector | Internal API only; default Windows; no schema change | Repository contract |
| src/repositories/postgres-insider-risk/telemetry-store.ts | BACKEND | Exact Linux process key in scoped query | Read-only SQL; default Windows key unchanged; no migration | SQL binding/order/key tests |
| src/types/user-management.ts | READ MODEL | Re-export the extracted activity type without import breakage | Type-only compatibility; Windows fields preserved; no wire/database schema change | Typecheck + projection round-trip |
| src/app/api/agents/[agentId]/observations/route.ts | READ MODEL | Platform-aware coverage/session/current process | Existing authorized API; Linux-specific truth; reads only | Mocked route pages/sessions |
| src/components/operational/endpoint-control-tab-panels.tsx | UI | Provider-appropriate sensor denominator | No backend authority; preserve Windows view; none | Capability UI wiring |
| src/components/operational/endpoint-control-workspace.tsx | UI | Linux read-only response/filtering | UI not authorization; Windows actions preserved; none | Both provider contexts |
| src/features/agents/components/agent-detail-overview-sensors.tsx | UI | Linux session/capability/unsupported USB truth | No authority grant; Windows SCM/WTS retained; none | Session states/provider copy |
| src/features/agents/components/agent-detail-workspace.tsx | UI | Linux command/operations unavailable | No execution boundary reliance; Windows unchanged; none | Both providers and disabled tabs |
| src/features/agents/components/agent-fleet-capabilities.ts | UI | Include six Linux providers in mixed fleet | Catalog projection only; none | Mixed capability resolution |
| src/features/agents/components/agent-sensor-visualization.tsx | UI | Render six Linux sensors | Unsupported is not error; Windows details retained; none | Provider sensor projection |
| docs/specs/2026-10-24-a2d6-linux-readonly.md | DOCS | Scope/invariants/rollback plan | Narrative only; revise live work as blocked | Scope/readback |
| Linux/source/insideer-linux-agent/src/config.rs | LINUX PRODUCER | Default read-only profile | Config boundary only; no Windows; no migration | Default/production/lab flags |
| Linux/source/insideer-linux-agent/src/contracts.rs | CONTRACT | Emit existing optional heartbeat capabilities | Authority 1.5 schema unchanged; no Windows; none | Serialized heartbeat |
| Linux/source/insideer-linux-agent/src/providers/process.rs | LINUX PRODUCER | Retain observed boot UUID | Existing provider truth; no Windows; none | Collector identity |
| Linux/source/insideer-linux-agent/src/runtime.rs | LINUX PRODUCER | No command traffic; metadata identity/normalization | No new command trust; optional observation-state JSON; no migration | Producer fixtures and no-traffic cycles |
| Linux/tests/contract.rs | TEST | Heartbeat capabilities fixture | Synthetic test only | Existing contract suite |
| Linux/tests/integration.rs | TEST | Transport fixture includes capabilities | Mock transport, not Dashboard live proof | Existing integration suite |
| Linux/tests/runtime_cycle.rs | TEST | Mark legacy local command fixture non-fleet | Lab-only fixture, not fleet enablement | Legacy + read-only regressions |

## Closure Diff File-by-File

These are bounded extensions of the reviewed L1 fixes, including concrete
compatibility/quality defects found during qualification. All product rows have
focused deterministic regression coverage and the full applicable static gates.

| File | Class | Required purpose | Authority / Windows / persistence impact | Focused verification |
| --- | --- | --- | --- | --- |
| src/lib/agents/session-presence-view.ts | READ MODEL | Shared freshness/completeness projection for empty snapshots | No wire authority; Windows SCM/WTS identity retained; reads only | Both-provider session matrix and route tests |
| src/services/agent-control-plane/command-provider.ts | BACKEND | Shared strict enrolled-platform guard, extracted for R8 | Linux denied independently of flags; scoped Windows positive path; no write | Actual command route/service abuse tests |
| src/lib/agents/status.ts | READ MODEL | Prevent missing/stale Linux providers showing healthy | Linux-only status rule; Windows branch unchanged; none | Missing/unobserved/stale heartbeat controls |
| src/repositories/development-insider-risk.repository.ts | BACKEND | Deterministic mixed-provider paging and exact Linux process key | Same scope checks; Windows identity fallback preserved; existing JSON only | Actual in-memory repository pages/filter/ties/PID reuse |
| src/services/agent-control-plane/fleet.service.ts | BACKEND | Provider-specific detail status, policy/privacy and enrollment OS | Linux read-only projection; Windows path retained; no schema change | Actual detail projection and enrollment tests |
| src/services/agent-control-plane/shared.ts | UI | Truthful Linux source-only enrollment instruction | Existing Windows signed enrollment helper unchanged; none | Provider copy and typecheck |
| src/services/endpoint-intelligence/presentation.ts | READ MODEL | Preserve raw observational labels | Linux metadata only; Windows labels unchanged; none | File/network projection tests |
| src/types/endpoint-activity.ts | READ MODEL | Extract activity type with approved optional identity/limits | No runtime grant; Windows fields retained; no database change | Typecheck and mixed read-model tests |
| src/features/agents/components/agent-provider-copy.ts | UI | Linux limits and shared privacy text, extracted for R8 | Presentation only; Windows fallback/privacy retained; none | Provider copy controls |
| src/features/agents/components/agent-detail-activity-policy.tsx | UI | First-observed semantics and disabled command polling | Linux copy only; Windows policy fields unchanged; none | Projection/copy tests, typecheck/build |
| src/features/agents/components/agent-detail-support.tsx | UI | Explicit unsupported Linux desktop/command trust | No execution authority; Windows existing trust copy retained; none | Source/UI wiring checks, Support audit |
| src/features/agents/components/agent-fleet-hero.tsx | UI | Explicit Linux/mixed/Windows sensor catalog | OS-bound presentation only; Windows eleven default retained; none | Mixed catalog/static markup controls |
| src/components/operational/endpoint-control-details.tsx | UI | Linux file metadata without Windows USB/registry/enterprise controls | UI is not auth; Windows tabs retained; none | Provider wiring/unsupported route tests |
| src/components/operational/endpoint-control-file-activity-sections.tsx | UI | Paged Linux first-observed/metadata-change labels | No file causality promotion; Windows labels unchanged; none | Normalization/read-model matrix, build |
| src/components/operational/endpoint-control-network-panel.tsx | UI | Distinguish observed socket disappearance | Linux raw term retained; Windows labels unchanged; none | Raw socket close fixture and projection |
| src/components/operational/endpoint-control-observation-query.tsx | READ MODEL | Carry existing provider truth/session availability | Internal view type only; no wire authority expansion; none | Actual route response tests + typecheck |
| src/components/operational/endpoint-control-overview-session.tsx | UI | Linux foreground/clipboard explicitly unsupported | Windows session context retained; no authority; none | Provider wiring checks + build |
| src/components/operational/endpoint-control-overview.tsx | UI | Pass explicit platform to context | Existing Windows default preserved; no authority/persistence | Typecheck/build and provider wiring |
| src/components/operational/endpoint-control-process-panel.tsx | UI | Show exact Linux boot/tick identity | Read-only ticks, never epoch/target authority; Windows entity label retained; none | Full-u64 identity and mixed projection tests |
| src/components/operational/endpoint-control-user-context-panel.tsx | UI | Shared session freshness truth and provider wording | No new contract; Windows SCM/WTS retained; none | Both-provider session matrix, route and UI wiring |
| tests/load-source-module.mjs | TEST | Execute actual source with mocked external boundaries | Explicit PostgreSQL import refusal; no live DB or authority | Four new suites, 26 tests in full unit run |
| tests/unit/a2d6-l1-command-boundary.test.mjs | TEST | Direct five-command abuse, delivery and callbacks | Synthetic scopes; Windows positive transition control; no live writes | 5 tests PASS |
| tests/unit/a2d6-l1-control-plane.test.mjs | TEST | Enrollment/heartbeat/policy/ingest/detail invariants | Actual services with scoped in-memory boundaries | 8 tests PASS |
| tests/unit/a2d6-l1-read-model.test.mjs | TEST | Identity/session/catalog/copy compatibility | Actual read models and React static markup, not browser proof | 9 tests PASS |
| tests/unit/a2d6-l1-repository.test.mjs | TEST | Paging/current identity/SQL bindings/observation responses | In-memory store and SQL audit only; no PostgreSQL execution | 4 tests PASS |
| tools/qualification/a2d6-l1-contract.mjs | QUALIFICATION | Actual Rust synthetic serialization -> Dashboard validator/read model | Authority unchanged; fixtures not host observations | 17/17 PASS |
| tools/qualification/a2d6-l1-gates.mjs | QUALIFICATION | Pinned DB-free gates and external hashed logs | No runtime/server launch; build uses existing config guard | Twelve Dashboard and ten Windows gates PASS |
| qualification/a2d6-l1/A2D6_L1_FINDINGS.md | QUALIFICATION | Complete change/defect register | Narrative only | Changed-path coverage check |
| qualification/a2d6-l1/A2D6_L1_NORMALIZATION.md | DOCS | Raw/canonical/truth/loss mapping | No new fields/schema/authority | Cross-check producer and 17 contract cases |
| qualification/a2d6-l1/A2D6_L1_POLICY_APPLICABILITY.md | DOCS | Distinguish validated policy from actually applied controls | No hot-application or enforcement claim | Policy/runtime/projection source review |
| qualification/a2d6-l1/A2D6_L1_FINAL_REPORT.md | QUALIFICATION | Replace superseded stop status with bounded closure | Prior report preserved in L1A history; no historical evidence mutation | External exact-source/gate readback |
| Linux/source/insideer-linux-agent/src/runtime_readonly_tests.rs | TEST | Synthetic producer matrix and no-command-traffic cycles | Test-only module; no host machine-id/logind substitution | Both feature profiles and exported fixture validation |

## Performance Review Boundary

Static review complete: provider projection scans six catalog entries; heartbeat
collections remain schema bounded; paged observations retain page-size limits.
The new command guard performs one scoped Agent lookup per request, not per row.
No per-row network request, new UI polling interval, render update loop or
unbounded new collection was introduced. Linux identity parsing is cached once
per endpoint event during projection. The SQL path remains shared, scoped and
paged. Provider/queue/event-batch bounds remain configured and validated. The
read-only command worker returns before transport, retry and journal replay.
No runtime performance PASS is possible without approved measurements. Existing
live/RLS/reconnect/resource qualification remains blocked.

## Execution Notes

- R8 first detected 21 hotspots against the unchanged ceiling of 18. Only the
  three new crossings were split; R8 now passes 27/27 with 18 hotspots and zero
  cycles. No baseline exemption/ceiling was increased.
- The first build attempt rejected qualification-only environment variables in
  the development profile. The harness was corrected, not the config guard.
- Linux run_checks.py completed format/check/both test profiles/Clippy, then
  stopped because cargo-audit is absent in WSL. That runner is not reported as
  fully passing. The installed Windows cargo-audit audited the exact unchanged
  Linux Cargo.lock separately: zero vulnerabilities, zero warnings.
- Windows RustSec: zero vulnerabilities, one Tokio informational warning
  RUSTSEC-2026-0386. No dependency update, advisory suppression or warning-free
  claim. The advisory concerns Unix AsyncFd; no direct source use was found.
- Historical Windows heartbeat.request.json contains null quality timestamps
  rejected by both previous/current validators. This pre-existing fixture defect
  is not hidden or fixed by schema widening; valid Windows controls pass.
- No database connected, migrations applied, browser/server started, Docker
  started, services changed, host identity fabricated or Linux commands enabled.

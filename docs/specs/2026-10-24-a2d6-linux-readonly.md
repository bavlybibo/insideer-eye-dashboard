# A2D6-L1 Linux Read-Only Fleet Integration

Status: IMPLEMENTATION_READY (static scope only); PARTIAL_ENVIRONMENT_BLOCKED
Baseline: Dashboard 5b091e66546bdea2ab369b0ae5b19ba6d61faf2d; Windows
19ed18f5b3e2ed2d9440c232a2752642c4d7d900; Linux
94104bff8b5a18ffdb60daaf5d252e93aef470e2
Change class: D5/D6, additive read-model and fail-closed provider integration
Owners: Agent control plane, endpoint intelligence, existing fleet presentation,
Linux configuration/runtime/providers
Contracts: Authority 1.5 / heartbeat 1.3 / SessionPresenceV1 1.0 unchanged
Security boundary: Existing scoped authentication, RLS and command authorization
Native proof required: Foreground Linux proof; distro/service/package separately blocked

Continuation boundary (2026-10-24): environment-independent implementation only.
No approved isolated DB or safe Linux VM exists. Do not start/install Docker,
create machine identity, install logind/systemd, mutate FOX/services or connect
to an unknown database. Live/browser/RLS/reconnect/resource proof is BLOCKED.
Expected milestone result after static closure: PARTIAL_ENVIRONMENT_BLOCKED.

## Problem and Scope

Authority 1.5 closed the session validator blocker. Dashboard views still assume
Windows session/USB semantics; Linux's command-off switch does not prevent
polling; Linux process events omit boot/tick identity components. Integrate the
six approved read-only providers without changing Windows runtime behavior.
Success requires scoped enrollment/heartbeat/policy/telemetry, mixed-fleet views,
truthful degradation, exact identity and Linux command refusal.

Non-goals: Linux commands, Network module, migrations, SessionPresenceV2, IAM-C.1,
Windows response changes, arbitrary shell, new collection scope, global redesign,
historical checkpoint changes, and release promotion.

## Behavioral Contract

- GIVEN explicitly enrolled Linux, WHEN capabilities are projected, THEN identity
  is LINUX_AGENT and Windows-only providers are unsupported, not error/offline.
- GIVEN Linux advertising command flags, WHEN a command is created or polled,
  THEN the server refuses before queue/delivery transitions.
- GIVEN the default Linux read-only profile, WHEN a cycle runs, THEN no command
  poll/ack/result/execution occurs. Legacy local command fixtures require explicit
  non-fleet qualification mode; they do not qualify shared signing or enable L1.
- GIVEN valid Linux sessions, WHEN heartbeat is ingested, THEN observed provider
  truth and bounded completeness persist without coercion. Invalid/cross-provider
  fields reject the whole heartbeat without overwriting current state.
- GIVEN Linux process telemetry, WHEN projected, THEN boot UUID, PID and decimal
  start ticks survive. Missing identity never gains PID-only response authority.
- GIVEN unavailable/partial/stale observations, WHEN viewed, THEN their limitation
  remains visible, not a healthy empty current snapshot.
- GIVEN network loss, WHEN the bounded queue accumulates, THEN records survive;
  restoration recovers receipts, stable event identities and processing ledger.
- GIVEN cancellation/restart, THEN existing bounded drain/durable recovery apply
  and no command worker gains authority.

## Invariants

Security: Scoped credentials/RLS remain mandatory. Linux command denial precedes
side effects and is independent of UI/advertised flags. No new trust protocol.

Privacy: No new collection scope, raw command lines, content, packet payloads or
sensitive paths. Boot/tick components are operational identity metadata.

Truth/Authority: Platform comes from enrolled os, never heuristics. Linux network
is AGENT_DERIVED, not NETWORK_SENSOR. Watched-file changes do not prove copy
causality or removable identity. Observed is not reconciled by wording.

Persistence/Recovery: Reuse existing scoped JSON records; no migration. Stop if
one becomes necessary. Old records without exact identity remain unavailable.

Runtime/Lifecycle: Fleet defaults read-only. Provider failure cannot authorize
commands. Expired policy receipts do not become fresh through HTTP success.

Compatibility/Migration: Authority artifacts and schema semantics unchanged.
Approved ProcessInstanceIdentityV2 is a read-model in existing telemetry metadata,
not a command/signing profile. Windows PID/start-time behavior is unchanged.

Performance/Resource bounds: Preserve provider/queue/batch limits. Observational
before/after timings only, no invented SLA. Keep builds off constrained C:.

UI/Accessibility/Operator clarity: Minimal existing surfaces; explicit provider
reason, disabled responses, unsupported providers outside health denominators.

Qualification/Provenance: Preserve exact L1A refs; separate source, deterministic,
WSL foreground, package, systemd, reboot and distro evidence classes.

## Data, State and Failure Model

Enrollment os remains platform authority. Linux typed process metadata requires
lowercase boot UUID, pid 1..u32::MAX and positive decimal u64 start ticks, never
floating point. Windows retains observed epoch identity. Malformed/absent
identity is unavailable, not fabricated or backfilled. Existing retention applies.

Unknown providers/enums, scope mismatch and malformed events fail closed.
Successful empty inventory differs from partial/unavailable/permission denied or
stale coverage. Timeouts retain queued data and policy freshness rules. Replays
retain existing idempotency/ledger semantics. Policy fields are classified as
SUPPORTED / NOT_APPLICABLE / UNSUPPORTED / IGNORED_BY_DESIGN.

States: unobserved -> starting -> observed active/degraded/error. Fresh heartbeat
-> stale -> offline by existing thresholds. Restored transport -> fresh validated
heartbeat, not automatically healthy providers. Illegal command transitions deny.
Cancellation follows existing drain; corrupt state follows existing fail-closed
recovery. No destructive database or FOX operation is needed.

## Threat Model

Assets: scoped endpoint records, credentials, durable queue and response authority.
Boundaries: enrollment/token exchange, authentication, schemas, scoped storage, UI.
Threats: spoofed capability flags, replay/stale truth, partial scans, PID reuse,
numeric precision loss, privacy leakage and queue exhaustion. Mitigations:
explicit platform gate, strict identity, bounded validation, existing receipts,
RLS, metadata-only collection and negative tests. Existing Linux signing remains
unqualified. WSL cannot establish distro/service/package safety. Existing Tokio
informational warning remains recorded and unsuppressed.

## Implementation Plan

1. Preserve exact L1A checkpoint refs with remote readback or LOCAL_ONLY. Done.
2. Add pure provider/identity helpers under src/lib/agents; enforce platform
   boundaries in command creation/delivery and heterogeneous capability projection.
3. Add Linux read-only profile in config/runtime; retain boot/ticks in process
   metadata and preserve provider quality. No command trust expansion.
4. Update existing Agent Detail, sensor/fleet and Endpoint Control only after
   backend truth exists. Preserve Windows navigation and behavior.
5. Add focused identity, unsupported-provider, scope and command-abuse tests;
   run full pinned Dashboard/Agent regressions and self-review the boundaries.
6. Run only deterministic mocked route/repository/component/source tests here.
   Defer actual Dashboard/database/Linux/browser flows to a separately approved
   isolated environment. Synthetic fixtures are not live provider observations.
7. Record exact commit/tree/manifests, lock/SBOM/image identities actually built;
   checkpoint qualified scope only and stop.

Rollback: checkpoint/a2d6-l1a-authority-1-5-2026-10-24 retains each accepted
candidate. No main/tag rewrite, migration or existing runtime replacement.

## Acceptance Mapping

Pure tests: explicit platform/capability/unsupported truth and decimal identity.
Service tests: malicious command flags; all five Linux commands denied without
queued/delivered state; scoped reads/RLS and malformed-input rejection.
Linux tests: read-only cycles have zero command traffic; identity normalization
and precision survive serialization; queue/recovery and legacy local tests pass.
Live: safe foreground Agent with unavailable providers labeled. Nonempty sessions
need actual observation or separately labeled fixture evidence.
Browser: Home, Agents/Detail, Endpoint Control, User/Support context, Policies,
Platform Health; zero uncaught errors, actionable Linux commands, provider ambiguity
or document overflow. Missing live proof yields PARTIAL, never PASS.

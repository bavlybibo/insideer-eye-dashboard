# A2D1 investigation and implementation specification

## Classification and baseline

- Task class: D8 cross-cutting, incorporating D3 persistence, D4 contract/truth, D5 authority boundaries, D6 Windows Agent semantics, and D7 qualification evidence.
- Agent source: mutable H13 development base, candidate core `99a4cb5015dc52b00679ddfc956130708cc7adf13e179b843b7010297b2e8f8e`.
- Canonical Contract Authority: 1.4, bundle SHA-256 `5283a1c00f40d549602d1de391e71cff1312b3091373f1717e660c9fe1e40f8c`.
- Dashboard baseline: Authority 1.3, heartbeat schema 1.0, heartbeat receipt v1.
- IAM boundary: IAM-B remains `BLOCKED`, `SHADOW_CAPABLE`, and legacy-authoritative. IAM-C is out of scope.

## Problem statement

The H13 Agent and Dashboard do not currently speak the same qualified contract. H13 emits heartbeat 1.1 with structured sensor quality, prefers heartbeat authority receipt v2, and requires a scope/audience/content-bound policy receipt in production. The Dashboard accepts strict heartbeat 1.0, returns receipt v1 without receipt identity or expiry, does not issue policy authority receipts, persists only the reduced sensor projection in the managed-agent record, and renders six of ten canonical sensors in a decorative constellation.

Endpoint activity also derives a current-process claim from a bounded event window and truncates it to 40 entries, while network activity truncates to 60 entries. Those limits are not a complete inventory contract. The current UI copy therefore exceeds the evidence in several places even though the underlying telemetry remains privacy-safe.

## Evidence map

| Concern | Agent authority | Dashboard owner | Observed baseline |
| --- | --- | --- | --- |
| Contract authority | `contracts/authority/*` | `contracts/agent/authority/*`, `src/config/connected-experience.ts` | 1.4 versus 1.3 |
| Heartbeat | `src/models/identity_heartbeat.rs`, `contracts/heartbeat.request.json` | heartbeat types/schema/service and PostgreSQL record JSON | Agent 1.1 fields rejected or discarded |
| Heartbeat receipt | H13 `HeartbeatAuthorityReceipt` validation | connected-experience schema and heartbeat service | v2 required fields absent |
| Policy authority | `src/policy_validation.rs` | policy service/API | no authority receipt emitted |
| Sensors | `src/sensors/catalog.rs` | capability types and Agent detail UI | ten canonical sensors versus six rendered nodes |
| Safe commands | H13 `SafeCommandType` | `agentCommandTypes`, command schema/service/action rail | both contain 23; no cross-product drift gate |
| Process/network truth | H13 wake plus bounded reconciliation | endpoint-intelligence activity projection | fixed 40/60 truncation presented as current data |
| Privacy | Authority privacy contract and H13 telemetry | Agent detail/activity UI | raw content is excluded; exact copy/paste lineage is not available |
| Live proof | H13 development qualification | current Dashboard runtime | no A2D1 disposable Windows endpoint evidence identified |

## Research note

This stage depends on existing project-owned contracts rather than a new Windows API, cryptographic primitive, or dependency. The current primary sources are the H13 Rust models and validators plus Authority 1.4 artifacts. The policy hash contract is exact: recursively sort object keys, preserve array order, omit the top-level `authority` field, serialize compact JSON, then compute SHA-256. A correlation ID is workflow linkage and is never proof of provenance.

No external platform assumption is introduced. Windows-native and high-impact command behavior must still be proven on a separately identified disposable endpoint; it is not inferred from source or browser fixtures.

## Feature specification

1. Vendor the exact Authority 1.4 artifact set into the Dashboard and verify every manifest hash and bundle hash.
2. Accept heartbeat 1.0 and 1.1 intentionally. Preserve all H13 sensor quality, provider-composition, loss-domain, transition, generation, and coverage-scope fields in heartbeat and managed-agent JSON records.
3. Prefer `authority-bound-v2` heartbeat receipts with bounded identity and expiry. Retain v1 only as declared compatibility input, not as the emitted current protocol.
4. Issue `policy-authority-bound-v1` over the exact response policy using H13 canonicalization. Bind receipt, authority, policy hash, device audience, full scope, issue time, and expiry. Persist heartbeat and policy receipt records append-only under exact RLS scope.
5. Render all ten canonical sensors in an operational matrix with a detail rail. Required-provider degradation must remain visible and cannot be hidden by a healthy sibling.
6. Replace complete-inventory implications with bounded, paged server queries. Keep event history distinct from reconciled current process truth, and preserve exact process identity where supplied.
7. Preserve the foreground, clipboard, filesystem, USB, and network privacy boundaries. Do not add window/document titles, URLs, clipboard content, packet content, raw USB serials, raw paths, or fabricated copy/paste causality.
8. Generate and audit a machine-readable capability matrix against the actual Agent sensor and command declarations and the Dashboard registries. A future addition must fail until classified.
9. Keep every operator action capability-, permission-, policy-, scope-, freshness-, and provider-gated. Existing IAM and RLS patterns remain authoritative.

## Non-goals

- No IAM-C or target authorization enforcement.
- No new Agent sensor, command, privacy collection, arbitrary shell path, or release candidate.
- No exact source/destination path or human copy/paste claim.
- No claim of live Windows or populated-browser PASS without a real disposable endpoint and retained evidence.

## Qualification plan

1. Add contract/hash and Agent-to-Dashboard sensor/command drift gates.
2. Add heartbeat 1.1, receipt v2, and policy receipt unit/negative tests.
3. Add additive receipt persistence and paged endpoint-observation queries with PostgreSQL RLS tests.
4. Replace the sensor visualization and add truthful endpoint evidence panels and pagination.
5. Run Dashboard typecheck, lint, unit, integration, source audits, and production build.
6. Run Agent contract/static audits without changing the H13 source.
7. Browser-review populated protected pages against the authenticated runtime.
8. Attempt live Windows qualification only after a disposable endpoint is positively identified. Otherwise close A2D1 as `BLOCKED` and enumerate the missing native scenarios without substituting fixtures.


# A2D6-N1 Independent Network Backend Foundation

Status: PASS_STATIC_IMPLEMENTATION; database and live qualification blocked
Baseline: Dashboard 1e3756675d010ce235776365afb9d03a03a90285
Class: D8 (persistent state, contract/provenance and security boundaries)
Owners: independent Network domain; IAM catalog; existing shared DB/RLS helpers
Authority: Agent 1.5 / heartbeat 1.3 / SessionPresenceV1 1.0 unchanged
Live proof: unavailable; no database migration, SPAN/TAP or runtime enablement

## Problem and evidence map

The approved A2D6.1 Network handoff has a frozen 166-file clean source manifest,
corrected draft-2020-12 schemas, producer/replay/queue/detection implementation
and proposed backend examples. None is registered as a Dashboard producer.
Existing /network represents endpoint-derived observations and must be preserved.
Network sensors are independent scoped SERVICE principals, never endpoint Agents.

The baseline IAM target engine supports SERVICE, active membership, environment
scope, assignment expiry and service-compatible permissions. Its current generic
service credentials are read-only and do not bind a sensor. Network credentials
must therefore have an independent sensor binding and use the target evaluator;
the existing generic read credential path must not gain machine-write authority.
Only network.observations.ingest and network.sensor.heartbeat may be added.

Migration head is 047. Source-only 048 must stay in the approved independent
Network domain, use the existing DB pool and transaction-local RLS scope, and
never enter a test-only role/scope-function chain. Seven proposed tables own
sensors, credentials, observations, assets, correlations and immutable batches.
048 is explicitly staged and excluded from ordinary migration selection;
deployed schema/readiness authority remains 047 pending separate DB qualification.

## Research note (2026-10-24)

- JSON Schema object reference: https://json-schema.org/understanding-json-schema/reference/object
  Derived allOf records close with unevaluatedProperties, not a closed Base.
- PostgreSQL RLS: https://www.postgresql.org/docs/18/ddl-rowsecurity.html
  ENABLE/FORCE RLS and USING/WITH CHECK are needed; BYPASSRLS still bypasses.
  Static SQL checks cannot establish actual role enforcement or transaction proof.
- Pinned Node crypto: https://nodejs.org/download/release/v22.16.0/docs/api/crypto.html
  Use random high-entropy secrets and fixed-size verifier comparison. Equal-length
  timingSafeEqual alone does not establish timing safety of surrounding code.

## Behavioral contract and invariants

- Disabled is the ordinary runtime default; no module registration/UI replacement.
  Disabled producer requests must return before DB/auth dependencies are opened.
- Authentication precedes acceptance. A human session, Agent credential, foreign
  scope, foreign sensor, revoked/expired credential or absent IAM grant denies.
  Exact credential/sensor/resource policy narrows target IAM authority.
- Missing/invalid per-class retention disables ingestion. All retained records
  have bounded TTL, row/byte quota and explicit source versus server receipt time.
- Strict schemas reject unknown fields, invalid dates/enums/scopes and payload
  expansion. No packet payload, decryption, content inspection or endpoint inference.
- Versioned source-generation identity binds length-prefixed scope, sensor,
  provider, source epoch, stream, source-record identity and canonical digest.
  Original v1 IDs remain immutable provenance; timestamp/IP/port is insufficient.
- A durable scoped transaction binds immutable batch digest and per-item results.
  Same ID/same bytes is retry/duplicate; same ID/different bytes is conflict.
  No success receipt precedes persistence acceptance. Retry keeps original IDs.
- Independent flow/DNS/TLS/assets/health remain NETWORK_SENSOR. Endpoint-derived
  data stays AGENT_DERIVED. Relationships remain CORRELATED with evidence/window.
- Only four supplied deterministic detections are in scope; no production alert
  promotion. Adapter fields are explicit, classified, canonical-hashed and parsed.
  Unrepresentable approved mapping must be reported, not fixed by weakening V1.
- No Windows/Linux source change, command change, migration execution, main/tag/
  checkpoint movement, IAM-C.1, global UI work or new detection rule.

## Failure, lifecycle and threat model

Assets: sensor identity, service credentials, scoped minimized observations and
evidence references. Boundaries: provisioning, authenticated producer request,
target IAM/resource binding, strict validation, scoped persistence and read model.
Threats include credential reuse, cross-scope spoofing, replay/conflicting bytes,
generation collisions, quota exhaustion, false health and identity promotion.
Mitigations are fail-closed staged validation, exact resource binding, immutable
IDs/digests, bounded transport/transactions/queue, retention and provider labels.

Enrollment is one-use bootstrap -> active sensor credential; staged rotation has
bounded overlap/acknowledgement; expiry/revocation denies without cached grants.
Health distinguishes receipt/connectivity from freshness, source coverage, loss,
queue pressure and unknown state. HTTP success cannot establish healthy source.
Malformed or unauthorized input makes no observation write. Storage failure is
retryable without success. Crash/restart reuses durable generation/batch identity;
corrupt queue state must not manufacture an acceptance receipt. Shutdown drains
only to its existing bound. Failed expiry work cannot expand retention silently.

## Ordered implementation and qualification plan

1. Separate worktree at exact accepted L1 source. Preserve existing refs/Agents.
2. Hash-check and import only the frozen clean manifest; exclude generated state.
3. Reconcile strict schemas, IAM SERVICE/resource binding and evidence mapping
   against current source. Record contradictions before affected implementation.
4. Implement narrow Network types/validators/identity/retention/auth helpers,
   dedicated repositories/services and disabled producer routes. Split files by
   responsibility and preserve architecture ceilings and shared DB pool ownership.
5. Source-only migration after 047 with composite scoped keys/FKs, indexes and
   FORCE RLS. Static syntax/collision/predicate/recovery review; no DB access.
6. Integrate existing queue/detectors and explicit evidence/read-model seam only.
7. Execute retained 8 schema + 10 validator controls, focused negatives and
   idempotency/auth/retention/provider/mapping/disabled-mode tests. No mocks may be
   called database, transaction, RLS, capacity or live-network qualification.
8. Run all applicable pinned Dashboard/L1/Support/File Policy/IAM/A2D5 gates and
   build. Self-review correctness, security/privacy/truth, bounds and lifecycle.
9. Record findings, manifests and exact refs. Only passing static scope may gain
   the local implementation-ready checkpoint; no final tag or main promotion.

## Implemented reconciliation

The approved adapter-only decision is recorded in the N1 qualification packet.
DetectionEvidenceV1 parser/writer/privacy authority remains unchanged. N1 derives
only reasons representable by that parser, retains original Network reasons in
immutable source, and rejects truth-strengthening mappings. Alert promotion stays
disabled. A separate V2 transport profile carries source generation/ordinal
without adding properties to closed original V1 records.

Only the new durable N1 bridge negotiates that profile and exact receipt identity;
inherited unnegotiated backend workers are explicitly unregistered. No watcher,
capture or backend is automatically enabled. Passive observations/correlation
retain source scope and never acquire endpoint authority. Read-time evidence
availability/completeness remains separate from immutable source. Isolated DB
and live Network qualification are prerequisites for stronger runtime claims.

Rollback: discard only this separate worktree's future integration commits;
the accepted L1 implementation checkpoint and original repos remain untouched.

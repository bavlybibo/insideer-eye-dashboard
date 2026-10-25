# KNOWN_GAPS

Every PARTIAL / NOT IMPLEMENTED / BLOCKED row from IMPLEMENTATION_STATUS.md,
with reason and plan. Escalations map to the numbered questions in
`TEAM_NETWORK_MODULE.md` §50 ("Questions That Require INSIDEER Approval").

## BLOCKED — requires INSIDEER decision (§50)

### 1. Proposed `network-common-v1.schema.json` rejects its own records (Base/allOf defect) — BLOCKED on Contract Authority
- **What:** `$defs/Base` sets `additionalProperties:false`; every record
  schema extends Base via `allOf`. Under JSON Schema draft 2020-12,
  `additionalProperties` in Base cannot see sibling `allOf` branches, so
  every valid record with record-type-specific fields (flowId, queryName,
  tlsId, …) is rejected by the schema as shipped. Pinned by the test
  `shipped_schema_rejects_its_own_fixtures` (crate tests/contract_schemas.rs).
- **Why blocked:** changing a proposed contract's semantics is a §50
  "canonical identities / contracts" decision.
- **Team proposal:** remove `additionalProperties` from `$defs/Base` only and
  rely on the record-level `unevaluatedProperties:false` (exactly the closed
  set semantics the schemas intend). The implementation already validates
  against this minimally derived schema and additionally enforces closed
  keys structurally in Rust/TS, so no leniency is introduced by the
  derivation.
- **Escalates to:** §50 canonical-identity/contract question.

### 2. Retention policy values are proposals, not policy — BLOCKED on retention owner
- **What:** the migration carries declarative `retention_class` values
  (observation_90d, detection_400d, asset_state, metadata); actual retention
  durations and aggregate/expiry jobs are backend-owned and unset.
- **Escalates to:** §50 retention question.

### 3. DetectionEvidenceV1 mapping — BLOCKED on detection/evidence owner
- **What:** handoff §8 permits emitting typed DetectionEvidenceV1 only via an
  approved adapter. v0.1 emits canonical `NetworkDetectionV1` only; the
  mapping table (NetworkDetectionV1 -> DetectionEvidenceV1 fields incl.
  contentSha256/riskLevel/category) is drafted but not implemented.
- **Plan:** implement behind a feature flag after the mapping is approved;
  validate with the immutable `detection-evidence-v1-contract.ts` parser
  (copied read-only into contracts-used/).
- **Escalates to:** §50 DetectionEvidenceV1-mapping question.

### 4. Module registration / `network.workspace` exposure — BLOCKED on module-health owner
- **What:** capability `network.workspace` is documented in
  CAPABILITY_MANIFEST.json with its exposure conditions but not installable:
  registration requires approval, deployed backend, and IAM grants.
- **Escalates to:** §50 module-health exposure question.

### 5. Dashboard `/network` route adaptation — BLOCKED on Dashboard backend owner
- **What:** current routes were NOT touched (frozen boundary). A provider-
  neutral repository patch is sketched in
  `backend-integration/src/{api,repository}.ts` (framework-free handlers) but
  no Next.js route patch file is applied.
- **Plan:** produce a route patch PR series after contracts are approved.
- **Escalates to:** §50 API-routes question.

## PARTIAL

### 6. Live qualification (NETWORK_LIVE) — PARTIAL (recipe ready, lab absent)
- Recipe in `qualification/README.md`; requires the isolated lab network
  (SPAN/TAP + controlled DNS/TCP/TLS). All deterministic gates around it
  (replay determinism, detections, RLS, performance) executed and green.

### 7. Sensor service-principal credential lifecycle — PARTIAL
- Implemented: credential table (hashed, expiring, revocable) in the
  migration, bearer-token transport with TLS (rustls) and precise
  authentication/permission/rate-limit health states.
- Not implemented: control-plane issuance/rotation endpoints and mTLS client
  certificates. Proposed as the first post-approval backend PR.

### 8. Asset hostname/MAC depth — PARTIAL
- Zeek conn/dns/ssl carry no MAC and few trustworthy hostnames; assets get
  hostnames only from DNS A-record answers and TLS SNI on the server side.
  Classification beyond `printer`/`unknown` is deliberately not guessed.
- Plan: DHCP/ARP enrichment is future work (§46), require new sources.

### 9. Rare-destination baseline store — PARTIAL
- `DetectionContext.baseline_destinations` is caller-supplied (7-day scoped
  baseline). The persistence-side baseline aggregation query is designed but
  the ingestion job that maintains it is post-approval backend work; until
  then a missing baseline yields `completeness: partial` +
  `missingEvidence: ["baseline.destinationSeen"]` rather than silence.

### 10. SBOM (bonus F) — PARTIAL
- `cargo cyclonedx`/`cyclonedx-npm` generation is scripted in RUN_AND_TEST
  §10 and lockfile hashes are recorded; the CycloneDX artifacts themselves
  are environment-produced and must be regenerated at release sealing for
  `EXACT_PACKAGE` evidence.

## PARTIAL (live addendum)

### 14. Live credential bootstrap — PARTIAL
- `--sensor-credential FILE` reads `{"token": ...}` for the bearer transport;
  the register/rotation control-plane endpoints remain the post-approval
  backend PR (see #7). In live lab use, supply the token out-of-band.

### 15. Live baseline for NET-RARE-DEST-001 — PARTIAL
- Live ticks use the DetectionContext baseline supplied by config/test
  injection; the persistence-side 7-day baseline aggregation job is the same
  post-approval item as #9. Until then, a missing baseline yields
  completeness=partial + missingEvidence (never silence).

## NOT IMPLEMENTED (with plan)

### 11. NetFlow/IPFIX adapter — committed plan in `adapters/ipfix/README.md`
(contract reuse, template lifecycle as quality events, failure fixtures).
Required before any broad flow-export claim.

### 12. Active response / containment — NOT IMPLEMENTED by scope (§6, §43).

### 13. Dashboard UI work — NOT IMPLEMENTED by scope; team supplies API/empty/
error/loading examples only (§45).

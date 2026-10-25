# INSIDEER EYE Network Module v0.1 Engineering Handoff

Status: Implementation handoff specification
Prepared: 2026-10-10
Baseline: Dashboard `0.63.3-r13.5`, active Agent development `0.20.0-beta.4`, Contract Authority `1.4`
Change class if integrated into production: D8 (new provider domain, contracts, persistence, IAM, detection, and qualification)

The path aliases `AGENT_ROOT`, `DASHBOARD_ROOT`, and `SEALED_H13_ROOT` are defined in `CURRENT_INTEGRATION_BOUNDARY.md`. Copied files are read-only reference snapshots bound by `REFERENCE_SNAPSHOT_MANIFEST.sha256`. Files under `contracts/proposed/` and `starter-code/` are proposals, not current production authority.

## 1. Mission

Build an independent INSIDEER network-security/data domain that works without any Windows or Linux endpoint Agent. It must ingest bounded network evidence, normalize source formats into provider-neutral canonical records, persist/query them under tenant scope, produce a small deterministic detection pack, and expose truthful health/quality. Endpoint telemetry is optional enrichment only.

## 2. Project Context

The current Dashboard already has `/network` pages and APIs, but `DASHBOARD_ROOT/src/services/operational-network.service.ts` derives them from endpoint Agent `network_attribution` telemetry. The current module manifest `src/platform/modules/manifests/network-center.ts` declares `healthProvider: { providerId: "agent" }`. This is not an independent network sensor. Existing OpenAPI Network schemas are permissive `additionalProperties: true` consumer placeholders. Do not mislabel them as a production sensor contract.

The invariant remains:

```text
IMPLEMENTED != EXPOSED != LIVE_PROVEN
```

## 3. Current Integration Boundary

Current reusable consumers:

- UI/API routes under `DASHBOARD_ROOT/src/app/(platform)/network/` and `src/app/api/network/`.
- Current workspace aggregation in `src/services/operational-network.service.ts`.
- Network view types in `src/types/network/*`.
- Module registry in `src/platform/modules/{types,registry,catalog}.ts`.
- Detection/hunting/incident consumers under `src/services/soc/`, `src/lib/detection-evidence-v1-contract.ts`, and migrations `010`, `015`, `016`, `040`, `041`.

The new producer boundary is proposed in this package. It must be approved before product integration.

## 4. Team Ownership

The Network Team owns:

- Sensor/runtime and adapters for required sources.
- Provider-neutral normalization and deterministic record identity.
- Sensor health, queue/retry, deduplication, and replay.
- Proposed strict contracts and reference backend ingestion/API/persistence.
- Passive asset discovery and the bounded v0.1 detection pack.
- Synthetic/replay/live tests, performance results, build/release metadata, and integration handoff.

The team does not own endpoint Agents, current Dashboard redesign, IAM core, DetectionEvidenceV1 semantics, incidents, or existing migrations.

## 5. In Scope

Required v0.1:

- Network sensor health and capability manifest.
- Zeek JSON adapter for `conn.log`, `dns.log`, and `ssl.log`/TLS metadata.
- PCAP replay through a pinned Zeek test environment, not a new packet engine.
- Canonical flow, DNS, TLS, asset, detection, and sensor-health records.
- Passive asset discovery with conservative merge/classification.
- Durable bounded queue, batch ingestion, dedupe, persistence, filters/pagination.
- Four deterministic detections: rare outbound destination, scan/high connection rate, DNS failure burst, and beacon-like periodic connection.
- Optional endpoint enrichment with explicit correlation provenance.
- Local fixture/replay harness independent of Dashboard and endpoint Agents.

NetFlow/IPFIX adapter is RECOMMENDED for v0.1 if schedule permits, otherwise `PARTIAL` with a committed contract/fixture plan. It is required before claiming broad flow-export support.

## 6. Explicitly Out of Scope

No full packet capture platform, general-purpose DPI engine, firewall replacement, NAC, VPN, SD-WAN, universal firewall vendor support, automatic arbitrary switch/firewall containment, massive threat-intelligence platform, packet payload retention, TLS decryption, endpoint Agent dependency, or Dashboard rewrite.

## 7. Architecture

```text
SPAN/TAP or replay
 -> Zeek (required source adapter)
 -> source adapter
 -> canonical normalizer
 -> bounded durable queue
 -> network ingestion API
 -> scoped PostgreSQL repositories
 -> detection/correlation
 -> existing Network/SOC/Incident consumers
```

Recommended implementation: a standalone Rust 2021 sensor/normalizer daemon plus Dashboard-compatible HTTP/JSON contracts. The backend persistence/API may be delivered as an isolated TypeScript/SQL integration branch or reference patch. The starter crate is contract/replay scaffolding only.

## 8. Existing Components to Reuse

| Area | Actual source | Reuse |
| --- | --- | --- |
| Scope | `DASHBOARD_ROOT/src/types/tenancy.ts` | `EntityScope` unchanged |
| IAM evaluation | `src/services/iam/authorization-core.ts`, `src/lib/api/auth.ts` | fail-closed permission/scope checks |
| Network UI consumer | `src/types/network/*`, `src/app/api/network/*` | adapt behind repository/service boundary |
| Module registry | `src/platform/modules/*` | registration/capability model |
| Event semantics | `AGENT_ROOT/src/models/telemetry.rs`, `DASHBOARD_ROOT/src/types/insider-risk.ts` | normalized event/truth/privacy concepts |
| Detection evidence | `DASHBOARD_ROOT/src/lib/detection-evidence-v1-contract.ts`, migration `041_detection_evidence_v1.sql` | emit compatible typed analytic evidence only after approved adapter |
| Detection rules | `src/services/soc/detection-rule*.ts`, `src/schemas/detection-engineering.schema.ts` | use existing engine where shape fits |
| RLS | migration `013_enterprise_iam_platform.sql` | FORCE RLS + `insideer_scope_matches` |
| Incidents | migrations `010`, `016`; `src/services/soc/incident*.ts` | link by evidence/incident IDs, do not fork lifecycle |

## 9. Existing Components Not to Modify

Do not modify `SEALED_H13_ROOT`, endpoint Agent providers, Contract Authority 1.4, DetectionEvidenceV1, current IAM authorization, historical migrations `001` through `045`, local auth, or current live A2D3 qualification state. Do not replace the existing Agent-derived Network path in-place before independent provider data and migration/rollback are proven.

## 10. Shared Contracts

Reuse unchanged:

- `EntityScope`: tenant/org/environment and optional workspace/site.
- RFC3339 UTC timestamps with observed, received/ingested, first-seen, and last-seen meanings kept distinct.
- Operational truth: state, authority, provenance, freshness, evidence/receipt when applicable.
- Provider quality: provider ID/state, collection mode, coverage/scope, loss, restart count, observed time.
- Detection evidence privacy/completeness semantics.
- Existing incident IDs, device IDs, user IDs, and process identity only when supplied by their authoritative domains.

## 11. New Contracts Required

The package supplies PROPOSED JSON Schemas for:

- `NetworkObservationEnvelopeV1`
- `NetworkFlowV1`
- `DNSObservationV1`
- `TLSObservationV1`
- `NetworkAssetV1`
- `NetworkDetectionV1`
- `NetworkSensorHealthV1`
- `NetworkEndpointCorrelationV1`

These are not authoritative until accepted. Required Dashboard work after approval: strict request validators, new repository interface, forward-only migration, API response schemas, module-health provider, and OpenAPI definitions. Existing permissive `Network*` OpenAPI objects are insufficient.

## 12. Capability Model

Proposed module ID: `insideer.network`.

Required v0.1 capabilities:

```text
network.sensor.health.v1
network.ingest.flow.v1
network.ingest.dns.v1
network.ingest.tls_metadata.v1
network.asset_discovery.v1
network.detection.basic.v1
network.query.v1
network.workspace
```

`network.workspace` is exposed only when the module is registered, required query capability is available, module health is configured enough, and IAM grants `network.view`. Capabilities are never inferred from module version. Existing `network.entity-extension` may depend on `network.query.v1` and `network.workspace` after integration.

## 13. Identity / Entity Semantics

- `sensorId`: control-plane registered stable sensor identity, not hostname.
- `observationId`: deterministic provider namespace + source record identity/hash; unique inside exact scope.
- `flowId`: canonical hash of scope, sensor, protocol, endpoints, normalized time window, and source UID where present. Store source record ID separately.
- `networkAssetId`: scoped identity; prefer verified MAC plus zone/sensor context. IP-only identity is provisional and time-bounded.
- IP, hostname, MAC, endpoint `deviceId`, and user are separate claims. Do not merge merely because values co-occur once.
- Endpoint/process links are optional correlation records with method, window, confidence, evidence IDs, and state (`correlated`, `provider_verified`, `inferred`, `unknown`).

## 14. Data Flow

```text
source record
 -> adapter parse result
 -> canonical validation
 -> deterministic identity/dedupe
 -> durable queue
 -> scoped ingestion batch
 -> transaction: raw-minimized canonical record + asset update + detection inputs
 -> query APIs
 -> optional endpoint enrichment
 -> DetectionEvidenceV1/incident link when rules match
```

Malformed records are rejected/quarantined with bounded diagnostic metadata. Source/vendor fields never pass unvalidated to UI.

## 15. Source/Provider Design

| Source | v0.1 status | Produces | Notes |
| --- | --- | --- | --- |
| Zeek JSON `conn.log` | REQUIRED | flow/connection, assets | pin supported Zeek version |
| Zeek JSON `dns.log` | REQUIRED | DNS observations, assets | query/answer metadata only; no payload |
| Zeek JSON `ssl.log` | REQUIRED where present | TLS metadata | SNI/cert metadata only; no decryption |
| PCAP replay through Zeek | REQUIRED test adapter | deterministic source records | test/replay only by default |
| NetFlow v9/IPFIX | RECOMMENDED | flow metadata | separate adapter, template lifecycle required |
| Endpoint Agent | OPTIONAL enrichment | process/user/device link | never required for event validity |

No source parser may emit Dashboard view models directly.

## 16. Persistence Requirements

Propose new forward-only tables for sensors, flows, DNS, TLS, assets, asset identifiers/observations, detections, correlation links, and ingestion batches. Every customer-data table contains tenant/org/environment columns, composite scope indexes, FORCE RLS, and `insideer_scope_matches`. Preserve source timestamps and ingest time separately. Raw PCAP and payloads are not persisted. Define retention by record class and aggregate/expiry behavior. The included SQL is a review starting point only and must not be executed against current databases without approval.

## 17. API Requirements

Proposed producer APIs:

```text
POST /api/network/v1/sensors/register
POST /api/network/v1/sensors/{sensorId}/heartbeat
POST /api/network/v1/observations/batch
```

Proposed consumer APIs align to existing routes:

```text
GET /api/network/summary
GET /api/network/connections
GET /api/network/domains
GET /api/network/events
GET /api/network/sensors
GET /api/network/assets
```

All lists require bounded `page`/`pageSize`, stable sort, optional cursor for high-volume streams, explicit filters, scope metadata, correlation ID, provider/freshness truth, and errors that distinguish validation, auth, scope, provider, and retryable failures.

## 18. Permissions / IAM Requirements

Reuse current permissions: `network.view`, `network.connection.view`, `network.evidence.view`, `network.investigation.create`, `network.investigation.update`, `network.sensor.view`, `network.sensor.manage`, `network.export`, and governed action permissions. Add a producer/service permission only through the IAM catalog if service-account ingestion cannot be represented safely. Sensor credentials are service principals, not human sessions. TARGET authorization remains legacy-allow AND target-allow.

## 19. Tenant / Scope Requirements

Sensor registration binds one exact tenant/org/environment and optional site/zone. Every ingest record must match credential scope; body scope cannot override authenticated scope. Cross-scope IDs fail. Database sessions set all three `app.*` scope settings. No global asset merge across tenants or environments.

## 20. Health / Quality / Provenance

Sensor health is independent from endpoint health. Report configured/running state, source connectivity, last source record, last successful ingest, queue depth/utilization, parse failures, dropped/lost records, restart count, clock skew, coverage segments, software/source versions, and freshness. Required states: `starting`, `active`, `degraded`, `error`, `disabled`, `not_configured`, `authentication_failed`, `permission_missing`, `rate_limited`, `offline`. Dashboard labels cannot strengthen these.

Observation provenance is one of `network_observed`, `endpoint_observed`, `correlated`, `provider_verified`, `inferred`, or `unknown`. Correlation is never causal certainty.

## 21. Error / Failure Semantics

- Malformed source: reject/quarantine record, increment bounded counter, continue only if parser health remains acceptable.
- Unknown source schema/version: fail adapter closed.
- Duplicate observation: idempotent duplicate outcome, no double count.
- Out-of-order/late record: preserve event time and mark lateness; do not rewrite history silently.
- Sensor disconnect: health degrades/offline; queued data remains bounded.
- Backend unavailable: retry with jitter/backoff; enforce queue ceiling and report loss/backpressure.
- Clock skew: retain source timestamp, record skew, reduce confidence/freshness.
- Ambiguous asset identity: keep separate/provisional rather than unsafe merge.
- Endpoint enrichment unavailable: canonical network record remains valid.

## 22. Security Boundaries

Sensor input is untrusted. Bound line size, batch size, field length, collection length, decompression, parser time, and memory. Authenticate sensor to control plane with revocable, expiring credentials and TLS. No packet payload logging, no arbitrary file path ingestion from API, no dynamic code/plugin download, no shell command channel, and no containment action in v0.1. Protect local queue/config/credentials and verify release artifacts.

## 23. Privacy Boundaries

Collect connection/DNS/TLS metadata necessary for security analysis. Do not store payloads, decrypted TLS content, DNS packet payloads, HTTP bodies, credentials, cookies, or arbitrary headers. SNI, DNS names, IPs, MACs, and hostnames are customer security data; scope, retention, access, export, and audit them. Use minimization and configurable retention. Synthetic fixtures use reserved domains/IP ranges only.

## 24. Development Without Main Dashboard

The required first milestone is:

```text
known fixture -> adapter -> canonical record -> validator -> local repository -> deterministic detection
```

The starter crate and fixtures run without Dashboard, PostgreSQL, or endpoint Agents. A second integration lane uses a disposable PostgreSQL database and mock ingestion API. Dashboard UI work is not required to prove v0.1 sensor correctness.

## 25. Mock / Fixture Strategy

Include:

- Synthetic Zeek conn/dns/ssl JSON lines using RFC 5737/3849 addresses and `.test` domains.
- PCAP replay recipe and fixture hash; do not include customer captures.
- NetFlow/IPFIX sample/template fixtures if adapter implemented.
- Expected canonical JSON for every input.
- Duplicate, malformed, oversized, out-of-order, clock-skew, disconnect/reconnect, and source-version fixtures.
- Mock endpoint enrichment with matched, ambiguous, stale, and unavailable cases.
- Detection fixtures that deterministically fire once and negative controls that do not fire.

## 26. Required Files/Folders

Return:

```text
sensor-source/
backend-integration/
contracts-used/
contracts-proposed/
adapters/{zeek,ipfix-if-implemented,replay}/
fixtures/{source,canonical,expected,negative}/
detections/
tests/{unit,contract,integration,failure,performance,live}/
packaging/
qualification/
artifacts/
README.md
CHANGELOG.md
IMPLEMENTATION_STATUS.md
KNOWN_GAPS.md
SECURITY_PRIVACY_BOUNDARIES.md
CAPABILITY_MANIFEST.json
```

## 27. Suggested Source Tree

```text
crates/insideer-network-sensor/src/
  main.rs
  runtime/{supervisor,health,queue,transport}.rs
  adapters/{mod,zeek,ipfix,replay}.rs
  canonical/{envelope,flow,dns,tls,asset,detection,health,correlation}.rs
  normalization/{identity,time,quality}.rs
  detection/{rare_destination,scan,dns_burst,beacon}.rs
  storage/{atomic,queue,dedupe}.rs
backend-integration/
  schemas/
  repositories/
  services/
  api/
  migrations/
```

## 28. Build Requirements

For the recommended Rust sensor:

```bash
cargo fmt --all -- --check
cargo check --locked --all-targets --all-features
cargo test --locked --all-features
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo build --release --locked
```

Pin Zeek container/package version for replay. Backend integration must use the Dashboard-pinned Node `22.16.0` and npm `10.9.2`; run `npm run typecheck`, relevant unit/integration tests, `npm run openapi:check`, and build. Commands not present in the starter are `TO BE CREATED BY TEAM` and documented.

## 29. Runtime Requirements

The sensor runs as a supervised service/container with bounded memory, queue, CPU, file descriptors, and input rate. It exposes local health, clean shutdown, durable retry, and restart generation. It must not require an endpoint Agent. Define minimum Zeek/source versions, deployment topology, interfaces/segments, clock sync expectations, and storage sizing.

## 30. Configuration

Provide sanitized config for sensor ID/bootstrap, control-plane URL, scope, adapters, Zeek paths/socket, segment/zone labels, queue/batch bounds, retry, retention, privacy, detection thresholds, and TLS. Credentials come from protected secret files or platform secret injection. Unknown config versions fail closed. No production addresses/tokens in examples.

## 31. Unit Tests

Test every parser and normalizer field, timestamp conversion, direction, byte counters, endpoint normalization, TLS/DNS optionality, deterministic IDs, asset merge rules, provider quality, queue policy, and all detection functions. Include malformed and boundary values.

## 32. Contract Tests

Validate exact fixtures against every proposed schema. Reject additional properties where contracts are closed. Test required/optional fields, enum values, scope, timestamp precision, source/provider identity, quality, retention class, and compatibility. Validate any DetectionEvidenceV1 output with the current immutable parser; do not duplicate its semantics.

## 33. Integration Tests

- Zeek fixtures normalize to exact expected records.
- Replay is deterministic across two clean runs.
- Batch ingestion deduplicates and persists within one scope.
- Asset updates preserve first/last seen and conservative identity.
- Consumer API filters/pagination are stable.
- Detection outputs link exact evidence IDs.
- Endpoint enrichment can be disabled with no record loss.
- Sensor reconnect drains queue and health recovers only after proof.

## 34. Failure Tests

Malformed JSON, truncated line, unsupported Zeek version, missing required field, oversized line/batch, duplicate source UID, template loss for IPFIX, out-of-order timestamps, future skew, disk full, corrupt queue, backend 429/500/timeout, credential expiry/revocation, wrong scope, database constraint/RLS rejection, source disconnect, restart mid-batch, and ambiguous asset merge.

## 35. Performance Tests

Measure parser/normalizer records per second, p95/p99 latency, memory, queue growth/drain, batch size, dedupe cost, asset merge cost, API pagination, database write/read plans, and detection windows. Required initial target: sustain a documented lab rate (at least 5,000 source records/sec on stated hardware) for 30 minutes with zero silent loss; any loss is counted and health degraded. Final thresholds must include hardware and dataset.

## 36. Live Qualification

On an isolated lab network:

1. Generate controlled DNS queries and TCP sessions to reserved/test destinations.
2. Zeek observes conn/dns/TLS metadata.
3. Adapter emits valid canonical records.
4. Backend accepts/persists in exact scope.
5. Assets/flows/DNS/sensor health are queryable.
6. A selected deterministic detection fires with linked evidence.
7. Negative control does not fire.
8. Disconnect/reconnect proves health and queue behavior.
9. Optional endpoint Agent enrichment is tested separately and never required.

Fixture/replay is `DETERMINISTIC_BEHAVIORAL`; lab traffic is `NETWORK_LIVE`; only sealed artifact/hash with immutable validation is `EXACT_PACKAGE`.

## 37. Acceptance Criteria

- Each Zeek fixture produces the exact expected count and canonical bytes/fields.
- A malformed fixture is rejected with declared code and no partial authoritative record.
- Duplicate replay does not double count flows/assets/detections.
- No vendor-specific shape reaches consumer APIs.
- Network records remain valid with no endpoint correlation.
- Asset merge never promotes IP coincidence to verified device identity.
- Four detections pass positive and negative fixtures with documented thresholds.
- FORCE RLS tests prove cross-tenant/org/environment denial.
- API pagination/filter/sort is deterministic.
- Health becomes active only after source and ingest proof.
- No packet payload or secret appears in records/logs/evidence.

## 38. Required Evidence

Return fixture and PCAP hashes, pinned Zeek/source versions, adapter test output, schema results, replay determinism hashes, dedupe results, RLS tests, API tests, detection positive/negative results, performance report, live traffic recipe/results, queue/reconnect evidence, sanitized sample responses, binary/container hashes, lockfiles, SBOM, and requirement-status matrix.

## 39. Required Deliverables

Sensor source, adapters, canonical contracts, module/capability manifest, backend interfaces/migrations as isolated proposed integration, fixtures/replay samples, synthetic generator, detection pack, tests/results, qualification docs, limitations, performance notes, security/privacy boundaries, build/release metadata, README, changelog, and handoff notes.

## 40. Versioning

Version sensor binary, adapter format, canonical record schemas, and API independently. Additive optional fields may advance minor schema version; semantic or identity changes require a new major record version. Capability IDs are versioned where behavior changes. Source version support is explicit and tested.

## 41. Compatibility Rules

- Current Agent-derived Network APIs remain available during migration.
- New independent data carries explicit provider/source and cannot masquerade as Agent evidence.
- Consumers may dual-read only behind a documented adapter and truth label.
- Unknown schema/capability/provider versions fail closed.
- Endpoint correlation is additive and nullable.
- Existing incidents/detections keep their IDs/history.
- Removal requires deprecation and migration evidence, never an in-place reinterpretation.

## 42. Git / Branch / PR Expectations

Use an independent team repository or dedicated branch. Split PRs: schemas/spec, sensor/adapters, persistence/repository, detection pack, then optional Dashboard integration. Each PR includes threat/privacy model, dependency review, migration/rollback, tests, evidence class, and performance impact. Never edit old migrations; add forward-only migrations after approval.

## 43. Forbidden Changes

No endpoint Agent dependency, packet payload collection, raw vendor data in UI, fake healthy state, temporal correlation claimed as causality, auto-containment, arbitrary shell/plugin channel, IAM/RLS weakening, DetectionEvidenceV1 rewrite, historical migration edit, H13 mutation, or synthetic-as-live claim.

## 44. Known Risks

- SPAN/TAP loss and asymmetric routing reduce visibility.
- Zeek timestamps/source clocks may drift.
- NAT/DHCP and IP reuse complicate assets.
- MAC is unavailable beyond L2 segment.
- TLS metadata visibility declines with encrypted client hello.
- DNS-over-HTTPS/QUIC limits DNS visibility.
- Beacon and rare-destination detections need bounded baseline/warm-up to avoid false positives.
- Current Network UI assumes Agent-derived process/device context.
- Current OpenAPI Network schemas are permissive placeholders.

## 45. Future Integration

After approval and backend deployment:

```text
insideer.network registered
 + required network.* capabilities healthy
 + IAM permits
 -> Network workspace enabled
```

Existing Network routes can be adapted to a provider-neutral repository. Endpoint Agent observations become one optional source alongside Zeek/IPFIX. Detection evidence feeds the existing SOC/Incident paths. The team supplies API/empty/error/loading examples but does not rebuild the Dashboard.

## 46. Future Work - NOT v0.1

Suricata, full IPFIX vendor matrix, EDR correlation, DHCP/CMDB/cloud enrichment, threat-intelligence platform, long-term packet capture, DPI, encrypted traffic analytics, active response/firewall orchestration, NAC, distributed sensor management, and large-scale data lake optimization.

## 47. Definition of Done

Done requires strict approved-or-proposed contracts, independent sensor execution, deterministic replay, scoped persistence/API, four tested detections, no endpoint dependency, security/privacy review, performance and live qualification, hashes/SBOM, and every requirement labeled `DONE`, `PARTIAL`, `NOT IMPLEMENTED`, `BLOCKED`, or `NOT APPLICABLE`. "Mostly done" is invalid.

## 48. Final Submission Checklist

- [ ] `IMPLEMENTATION_STATUS.md` covers every section.
- [ ] Canonical schemas validate all positive/negative fixtures.
- [ ] Zeek conn/dns/TLS adapters complete.
- [ ] PCAP-through-Zeek replay deterministic.
- [ ] NetFlow/IPFIX status explicit.
- [ ] Four detections include thresholds, evidence, false positives, MITRE mapping where appropriate, and fixtures.
- [ ] Sensor health/loss/freshness truthful.
- [ ] FORCE RLS isolation proven.
- [ ] Endpoint correlation optional and provenance-labeled.
- [ ] API filter/pagination examples included.
- [ ] No payload/customer/secrets/path leakage.
- [ ] Build/container/SBOM hashes included.
- [ ] No current production/H13 file modified.

## 49. Detection Pack v0.1

The included `detection-pack/network-detections-v0.1.json` is normative for fixtures, not automatically production-enabled:

1. `NET-RARE-DEST-001`: destination absent from a scoped 7-day baseline, minimum 3 connections in 15 minutes; medium; suppress approved destinations and new-sensor warm-up.
2. `NET-SCAN-001`: one source contacts at least 20 unique destination IP/port pairs in 60 seconds; medium/high by breadth; exclude approved scanners.
3. `NET-DNS-BURST-001`: at least 50 DNS queries in 60 seconds with NXDOMAIN ratio at least 0.70; medium; exclude resolvers/update services by approved identity.
4. `NET-BEACON-001`: at least 8 connections to one destination with coefficient of variation <= 0.10 over intervals and minimum span 7 minutes; medium; exclude approved monitoring.

Every detection outputs canonical `NetworkDetectionV1`, references exact evidence IDs, and records missing evidence/completeness.

## 50. Questions That Require INSIDEER Approval

Stop and ask before changing canonical identities, retention, provider-truth terms, capability/permission catalogs, API routes, database schema, DetectionEvidenceV1 mapping, incident lifecycle, module-health exposure, or any active response. Do not resolve shared semantics independently.

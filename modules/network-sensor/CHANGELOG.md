# Changelog

## [0.2.0] — 2026-10-23 (live capture addendum)

### Sensor (sensor-source/crates/insideer-network-sensor) 0.1.0+live
- Added `--watch DIR` live mode: notify(7)/inotify tailing of conn/dns/ssl.log
  with Zeek rotation handling (seam drained to EOF, new file from offset 0,
  partial-line carry), a 250ms safety pump, and clean SIGINT shutdown that
  drains watcher, queue, and batcher.
- Added `src/live/`: watcher, streaming pipeline (UNCHANGED batch adapters;
  bounded queue; backpressure throttles with rate-limited warning, zero
  silent loss), sliding detection windows per scope (scan/dns 60s, beacon
  480s, rare-dest 900s retention; 250ms ticks; episode dedupe preserves
  batch fire-once semantics; allowlist/warm-up outcomes persist auditable
  provider_verified evidence records), and the orchestrator (1s/100-record
  batches to the control plane with existing dispositions/retry, or local
  JSONL sink; heartbeat every 10s; JSON stats line per interval on stderr).
- Added live health policy on the SAME closed ten-state set: active needs
  fresh source record AND successful ingest (60s), degraded after 60s of
  Zeek silence, offline after 300s; recovery to active only after both
  proofs return (unit + integration tests).
- Added optional `live` config block (unknown fields rejected, bounds fail
  closed); `--stats-interval`, `--backend`, `--sensor-credential`, `--out`,
  `--config` CLI flags; one-shot `--ingest` unchanged.
- Added 20 tests (15 unit + 5 integration incl. live-canonical-bytes equality
  with the batch fixture, rotation seam, health degrade/recover, stats shape).
- Dependency addendum: `notify = "7"` added. Deliberately NOT added: `tokio`
  (transport and queue are synchronous; threads + notify channel deliver the
  same behavior without rewriting the transport) and `toml` (config stays
  JSON). Sensor SBOM regenerated (91 components).
- Verified unchanged: all 100 prior tests still green (120 total), self-test
  SHA-256 values identical, replay determinism corpus digest identical
  (38c24261…), canonical contracts/detections/health states untouched.

All notable changes in this network-team implementation return. The format
follows Keep a Changelog; versions are per-component (handoff §40).

## [0.1.0] — 2026-10-23

### Sensor (sensor-source/crates/insideer-network-sensor) 0.1.0
- Added the 8 PROPOSED canonical contracts as strict Rust types (closed
  schemas, schema-enum parity, per-record validation) plus the polymorphic
  `CanonicalRecord` and `NetworkObservationEnvelopeV1` (additive proposal).
- Added Zeek conn/dns/ssl JSON adapters: deterministic SHA-256
  observationId/flowId (scope+sensor+protocol+endpoints+time-window+uid),
  zoning-derived direction, per-record fail-closed quarantine with a closed
  adapter error set, oversized-line rejection (never truncation).
- Added PCAP-through-Zeek replay adapter pinned to `zeek/zeek:6.0`
  (6.0.4, digest recorded): content-derived UID surrogates make two clean
  replays byte-identical (proven; manifest in artifacts/).
- Added passive asset discovery with separate claims and conservative merge:
  MAC-verified across IP changes, IP-only provisional and time-bounded,
  conflicting MACs stay ambiguous, printer classification from port signals.
- Added detection pack v0.1 (4 rules) with exact evidence IDs,
  completeness/missing-evidence, seeded jittered CV computation, and
  allowlist/warm-up outcomes as explicit auditable suppressions.
- Added runtime: bounded in-memory queue with counted backpressure, durable
  JSONL spool with corrupt-tail recovery and counted drop-oldest, retry with
  full-jitter exponential backoff over the closed 10-code API error set,
  evidence-gated health over the closed 10-state sensor set, strict JSON
  config that fails closed on unknown versions.
- Added optional endpoint correlation records (method/window/confidence/
  state); ambiguous overlap yields no record rather than a guess.
- Added tooling: `--self-test` (bonus A), `--fixturegen`/`--gen-pcap`
  (bonus E), `--perf` harness with zero-silent-loss accounting, synthetic
  PCAP writer (Ethernet/IPv4/TCP/UDP/DNS + minimal TLS ClientHello).
- Performance qualification: 9,000,000 records at the 5,000/s x 30-minute
  target — sustained 423,196.7 rec/s, p95 2µs / p99 3µs, zero silent loss.

### Backend integration (backend-integration) 0.1.0
- Added strict TS validators mirroring the JSON Schemas (closed keys, enum
  parity, bounds, RFC3339, scope-match enforcement) and the 10-code error
  model shared with the sensor transport.
- Added PROPOSED forward-only migration extending the starter reference:
  sensor/sensor_credential/observation/asset_identifier/asset_observation/
  endpoint_correlation/ingestion_batch, separate observed_at/ingested_at,
  retention classes, composite scope indexes, FORCE RLS +
  insideer_scope_matches on every customer-data table.
- Added repository (Postgres with per-transaction app.* scope GUCs +
  in-memory twin) and framework-free producer/consumer handlers with
  per-item dispositions and pageSize 1-250 stable pagination.
- Added tests: 10 unit (validators), 4 integration on disposable PostgreSQL
  16 (dispositions incl. replay duplicates + foreign-scope rejection,
  pagination/scope binding, FORCE RLS + cross-tenant/org/env denial +
  fail-closed unscoped access), OpenAPI structural check.

### Contracts / packaging / qualification
- Added `contracts-proposed/network-observation-envelope-v1.schema.json`
  (additive; batch maxItems 1000).
- Pinned Zeek replay environment in `packaging/zeek.version.txt`.
- Added sanitized config example, capability manifest
  (`insideer.network`, 8 capabilities + optional correlation), replay
  determinism + perf + binary/lockfile artifacts, qualification results and
  NETWORK_LIVE lab recipe.

### Fixed / discovered
- Discovered and escalated: the shipped `network-common-v1.schema.json`
  rejects its own record fixtures under draft 2020-12 because `$defs/Base`
  sets `additionalProperties:false` while records extend Base via `allOf`
  (record-specific fields are "additional" to Base). Contract tests validate
  against a minimally derived schema and pin the finding with a test; final
  wording is a Contract Authority decision (KNOWN_GAPS #1).

# INSIDEER EYE Network Module v0.1 — Network Team Implementation

Status: **PROPOSED implementation handoff return**. This package extends the
incoming handoff with a complete, independently testable v0.1 sensor domain.
Nothing here is production authority; the invariant throughout is
`IMPLEMENTED != EXPOSED != LIVE_PROVEN`.

## What was built

1. **Canonical contracts (8)** — Rust structs + TS types + strict validators
   binding `contracts/proposed/network-common-v1.schema.json` 1:1 (closed
   schemas, `additionalProperties:false` / `unevaluatedProperties:false`),
   plus the additive `NetworkObservationEnvelopeV1` producer-batch proposal.
2. **Zeek adapters** — conn/dns/ssl JSON logs -> canonical records with
   deterministic SHA-256 identities, zoning-based direction, fail-closed
   per-record quarantine, and a PCAP-through-Zeek replay adapter whose
   content-derived UID surrogates make two clean replays byte-identical.
3. **Sensor runtime** — bounded durable queue with counted
   backpressure/drop-oldest, retry with jittered exponential backoff over the
   closed 10-code error model, evidence-gated health (closed 10-state set;
   `active` requires fresh source record AND successful ingest), restart
   generation, clean shutdown, strict JSON config (unknown versions fail
   closed).
4. **Identity/dedupe** — observationId/flowId per handoff §13; idempotent
   dedupe locally + authoritative scope-unique constraint in persistence.
5. **Passive asset discovery** — separate IP/MAC/hostname claims, conservative
   merge (`verified > stable_observed > provisional > ambiguous`), IP-only
   identity provisional and time-bounded, conflicts stay ambiguous.
6. **Detection pack (4 rules)** — NET-RARE-DEST-001 (T1041), NET-SCAN-001
   (T1046), NET-DNS-BURST-001 (T1071.004), NET-BEACON-001 (T1071) with exact
   evidenceIds, completeness/missing-evidence, and allowlists/warm-up as
   explicit auditable suppression outcomes (never silent drops).
7. **Persistence (PROPOSED branch)** — forward-only migration extending the
   starter reference: scoped tables, separate observed_at/ingested_at, FORCE
   RLS + `insideer_scope_matches` on every customer-data table.
8. **API (PROPOSED branch)** — producer register/heartbeat/observations-batch
   with per-item dispositions, consumer summary/list with pageSize 1-250,
   stable sort, closed 10-code error set.
9. **Optional endpoint enrichment** — NetworkEndpointCorrelationV1 with
   method/window/confidence/state; network records stay valid without it.
10. **Bonus features** — self-test CLI (A), replay determinism manifests (B),
    health degrades-on-evidence (C), allowlist-as-evidence (D), YAML scenario
    fixture generator + synthetic PCAP writer (E); SBOM tooling scripted (F).

## Quick start

```bash
# 1. verify the incoming package integrity
sha256sum -c PACKAGE_MANIFEST.sha256 && sha256sum -c REFERENCE_SNAPSHOT_MANIFEST.sha256

# 2. build + gate the sensor (Rust 2021; rustc 1.85+ due to transitive MSRVs)
cd sensor-source/crates/insideer-network-sensor
cargo fmt --all -- --check
cargo test --locked --all-features
cargo clippy --locked --all-targets -- -D warnings
cargo build --release --locked
./target/release/insideer-network-sensor --self-test   # canonical JSON + hashes, exit 0

# 3. replay determinism through the pinned Zeek container
cd ../../..
./scripts/replay_determinism.sh     # two clean runs must match byte-for-byte

# 4. backend integration (Node 22.16.0 / npm; disposable PostgreSQL 15+)
cd backend-integration
npm install && npm run typecheck && npm run test:unit
docker run -d --name insideer-pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=insideer_network -p 5432:5432 postgres:16-alpine
export DATABASE_URL="postgres://test:test@127.0.0.1:5432/insideer_network"
npm run test:integration && npm run test:rls && npm run openapi:check && npm run build
```

Full instructions: `RUN_AND_TEST.md`. Requirement status for all 50 handoff
sections: `IMPLEMENTATION_STATUS.md`. Gaps and escalations: `KNOWN_GAPS.md`.

## Package layout

See `IMPLEMENTATION_STATUS.md` §tree and `TEAM_NETWORK_MODULE.md` §26 for the
return-tree mapping. Key directories: `sensor-source/` (Rust crate),
`backend-integration/` (TS + SQL PROPOSED branch), `adapters/`,
`detections/`, `fixtures/{source,canonical,expected,negative}/`,
`tests/`, `packaging/`, `qualification/`, `artifacts/`, `contracts-used/`,
`contracts-proposed/`.

## Live deployment example

```bash
# 1. Zeek on the NIC (JSON logs to a host mount)
docker run -d --net=host --cap-add=NET_RAW \
  -v /var/log/zeek:/log -w /log \
  zeek/zeek:6.0 -i eth0 -e 'redef LogAscii::use_json=T;'

# 2. Sensor live mode: tail, detect, persist, heartbeat
./sensor-source/crates/insideer-network-sensor/target/release/insideer-network-sensor \
  --watch /var/log/zeek/ \
  --backend https://api.insideer.test \
  --sensor-credential /etc/insideer/sensor.json \
  --stats-interval 10

# 3. Live stats (stderr):
# {"ts":"2026-10-23T...","rec_per_sec":4500,"queue_depth":3,"health":"active","last_detection":"NET-BEACON-001"}
```

Live mode reuses the batch adapters, detection rules, transport, and health
model unchanged: canonical record bytes are identical for the same source
line (verified by `cargo test --test live`), detections fire on sliding
windows (scan/dns 60s, beacon 480s, rare-dest 900s) within ~1s of the
threshold, and health reports `active` only with fresh source AND ingest
proof (degraded after 60s of Zeek silence, offline after 300s). File
rotation is handled at the seam (old file drained to EOF, new file read from
offset 0) — proven by test. `IMPLEMENTATION_STATUS.md` §5.1 tracks the
addition.

## Non-claims

- Proposed schemas/migrations/API are **not** current production authority.
- Replay/fixture evidence is `DETERMINISTIC_BEHAVIORAL`, not `NETWORK_LIVE`
  (lab recipe documented, not executed).
- The Dashboard `/network` routes were NOT modified in place; integration is
  proposed as patches only.
- No packet payloads, decrypted TLS, DNS packet payloads, HTTP bodies,
  cookies, or credentials are collected anywhere in this package.

# Run & Test Guide

Everything needed to reproduce this package's gates. Unless noted, commands
were executed in this qualification environment (Linux x86_64, rustc 1.99.1
via rustup with a project override, Node 22.16.0, Docker 29.x) and are green.

## 1. Prerequisites

- Rust toolchain, edition 2021 (rustc ≥ 1.85 required by current transitive
  crates' MSRVs; this run used 1.99.1): rustup, `rustfmt` + `clippy`
  components.
- Node 22.16.0 / npm 10.9.2 (nvm: `nvm use 22.16.0`).
- Zeek container pinned in `packaging/zeek.version.txt`
  (`zeek/zeek:6.0`, Zeek 6.0.4, digest recorded there). The replay adapter
  refuses any other image.
- Docker (for the Zeek replay and disposable PostgreSQL).
- Optional: PostgreSQL 15+ disposable instance for integration tests
  (postgres:16-alpine used here).

## 2. Verify package integrity

```bash
cd INSIDEER_EYE_NETWORK_TEAM_HANDOFF
sha256sum -c PACKAGE_MANIFEST.sha256
sha256sum -c REFERENCE_SNAPSHOT_MANIFEST.sha256
```

Expected: 113/113 and 61/61 OK (verified before and after this work).

## 3. Build the sensor

```bash
cd sensor-source/crates/insideer-network-sensor
cargo fmt --all -- --check
cargo check --locked --all-targets --all-features
cargo test --locked --all-features
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo build --release --locked
```

Expected: fmt clean; 100 tests pass (72 lib + 22 detection + 6 contract);
clippy clean under `-D warnings`; release binary builds. Note: use the
rustup-managed cargo (e.g. `export PATH="$HOME/.cargo/bin:$PATH"`) if a
distro cargo older than 1.85 shadows it.

## 4. Self-test (bonus feature A)

```bash
./target/release/insideer-network-sensor --self-test
```

Expected: prints canonical JSON for every bundled fixture + SHA-256, one
`{"adapter":...,"status":"pass"}` line each, exit 0.

## 5. Run replay determinism check (bonus feature B)

```bash
cd ../../..
./scripts/replay_determinism.sh
```

Expected: two clean Zeek replays produce identical canonical bytes; the
script prints `PASS: two clean runs byte-for-byte identical` and writes
`artifacts/replay-<timestamp>.sha256` (this run: 13 canonical records,
corpus digest `38c24261…`).

## 6. Run backend integration tests (PROPOSED branch)

```bash
cd backend-integration
npm ci               # or: npm install (first time)
npm run typecheck
npm run test:unit

docker run -d --name insideer-pg -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -e POSTGRES_DB=insideer_network -p 5432:5432 postgres:16-alpine
export DATABASE_URL="postgres://test:test@127.0.0.1:5432/insideer_network"

npm run test:integration
npm run openapi:check
npm run build
```

Expected: typecheck clean; 10 unit tests; migration applies
(000/001/002 — 002 creates the `NOSUPERUSER NOBYPASSRLS` test role so RLS is
actually exercised); 4 integration tests pass (dispositions/replay-dupes/
pagination + RLS suite); openapi:check OK; build (compile verification —
Node 22 executes TS sources directly via type stripping, no dist emit)
succeeds.

Note: if the environment's nvm-shim `npm` misbehaves, invoke the system npm
for `install` (lockfile committed) and run scripts with
`~/.nvm/versions/node/v22.16.0/bin/node` — engines metadata still pins
22.16.0.

## 7. Performance test (target ≥5,000 rec/sec × 30 min)

```bash
cd sensor-source/crates/insideer-network-sensor
./target/release/insideer-network-sensor --perf --rate 5000 --duration 1800 \
  --report ../../../artifacts/perf-report.json
```

Expected (this run, artifacts/perf-report.json): 9,000,000 generated =
9,000,000 adapted + 0 failures (zero silent loss, asserted identity),
sustained 423,196.7 rec/sec, p95 2µs / p99 3µs; non-zero exit if the target
or the accounting identity is violated. Deterministic corpus generation also
covered by `cargo test --lib perf`.

## 8. Live qualification (lab only — NOT executed here)

See `qualification/README.md` §NETWORK_LIVE recipe:
1. Generate controlled DNS+TCP+TLS to 192.0.2.0/24 and `.test` domains.
2. Zeek (pinned 6.0.x) captures conn/dns/ssl logs from SPAN/TAP.
3. Sensor adapters emit canonical records (`truthState=provider_observed`).
4. Backend persists in the exact scope (RLS re-verified on that instance).
5. Each detection fires with linked evidenceIds.
6. Negative controls do not fire.
7. Disconnect/reconnect proves health degradation, bounded queue retention,
   and recovery only after fresh source+ingest proof.
8. Optional endpoint enrichment tested separately; network records remain
   valid without it.

Evidence label: lab traffic is `NETWORK_LIVE`; fixture/replay is
`DETERMINISTIC_BEHAVIORAL`; only sealed artifact+SBOM+manifest is
`EXACT_PACKAGE`.

## 9. Force RLS isolation test

```bash
cd backend-integration
export DATABASE_URL="postgres://test:test@127.0.0.1:5432/insideer_network"
npm run test:rls
```

Expected: cross-tenant/org/environment access denied on every table;
unscoped sessions see zero rows; foreign-scope inserts violate WITH CHECK.
(The RLS test connects via `insideer_app`, a NOSUPERUSER role created by
migration 002 — superuser connections bypass RLS and cannot prove this.)

## 10. Generate SBOM (bonus feature F)

```bash
cargo install cargo-cyclonedx
cd sensor-source/crates/insideer-network-sensor
cargo cyclonedx -f json        # writes insideer-network-sensor.cdx.json next to Cargo.toml
mv insideer-network-sensor.cdx.json ../../../packaging/sbom/sensor-sbom.json

cd ../../../backend-integration
npm install --no-save @cyclonedx/cyclonedx-npm
./node_modules/.bin/cyclonedx-npm --output-file ../packaging/sbom/backend-sbom.json --spec-version 1.6
```

Regenerate at release sealing for `EXACT_PACKAGE` evidence.

## 11. Final artifact hashes

```bash
sha256sum sensor-source/crates/insideer-network-sensor/target/release/insideer-network-sensor \
  > artifacts/binary.sha256
sha256sum packaging/sbom/* > artifacts/sbom.sha256
```

This run's hashes are committed in `artifacts/binary.sha256`
(binary `0a4e2e7a…`, sensor Cargo.lock `9679a693…`, backend package-lock
`7f7ef794…`).

## 12. Live mode quick-start (`--watch`)

```bash
cd sensor-source/crates/insideer-network-sensor

# Tail Zeek logs continuously, persist to a local JSONL sink, stats every 10s:
./target/release/insideer-network-sensor --watch /tmp/zeek-logs \
    --stats-interval 10 --out /tmp/live-out.jsonl

# Or against the control plane with a service credential:
./target/release/insideer-network-sensor --watch /var/log/zeek/ \
    --config packaging/config.example.json \
    --backend https://api.insideer.test \
    --sensor-credential /etc/insideer/sensor.json \
    --stats-interval 10
```

Expected: JSON stats lines on stderr every stats tick
(`{"ts":...,"rec_per_sec":...,"queue_depth":...,"health":"active|degraded|...","last_detection":...}`),
canonical records + detections written live (batch flush at 1s or 100
records), heartbeats every 10s when a backend is configured, clean shutdown
on ctrl-C (drains watcher + queue + buffer). Live integration tests:
`cargo test --test live` (5 tests: exact canonical bytes + live detection,
rotation keeps every record, silence degrades health, recovery to active
only with source+ingest proof, stats line shape).

Live capture labels records `truthState=simulated` unless the config sets
`truthState=provider_observed` (never silently upgraded).

## Troubleshooting

- `lock file version 4 requires -Znext-lockfile-bump` → distro cargo < 1.78;
  use the rustup toolchain (see §3 note).
- Replay fails `RuntimeUnavailable` → Docker or the pinned image missing;
  `docker pull zeek/zeek:6.0`.
- Integration tests skip silently → `DATABASE_URL` unset; they skip (not
  fail) without a database by design.
- macOS/ARM: Zeek image is multi-arch; perf numbers will differ — record
  hardware with any new performance claim (handoff §35).

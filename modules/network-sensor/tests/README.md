# Test suites and where they live

| Suite | Actual location | Run |
|---|---|---|
| unit | Rust `#[cfg(test)]` in sensor-source/crates/insideer-network-sensor/src/**; TS tests/unit | `cargo test --lib` / `npm run test:unit` |
| contract | crate tests/contract_schemas.rs (JSON Schema 2020-12 validation + closed-schema probes) + TS validators | `cargo test --test contract_schemas` |
| detection | crate tests/detections.rs (positive/boundary/negative/allowlist/warm-up) | `cargo test --test detections` |
| integration | backend-integration/tests/integration (ingest dispositions, pagination) | `npm run test:integration` |
| RLS/IAM | backend-integration/tests/integration/rls.test.ts (FORCE RLS, cross-scope denial, fail-closed unscoped) | `npm run test:rls` |
| failure | storage::queue corrupt-tail/backpressure tests; negative fixtures under fixtures/negative; replay quarantines | `cargo test --lib storage` + RUN_AND_TEST §4 |
| performance | crate src/perf.rs + `--perf` CLI; report at artifacts/perf-report.json | `insideer-network-sensor --perf --rate 5000 --duration 1800 --report artifacts/perf-report.json` |
| replay determinism | scripts/replay_determinism.sh | `./scripts/replay_determinism.sh` |
| live | qualification/ (lab recipe; NETWORK_LIVE requires the isolated lab) | see qualification/README.md |

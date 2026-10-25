# IMPLEMENTATION_STATUS

Return for `TEAM_NETWORK_MODULE.md` (50 sections). Status values:
`DONE | PARTIAL | NOT IMPLEMENTED | BLOCKED | NOT APPLICABLE`.
Hashes are `sha256:<first 16 hex>` of the primary evidence file (full digests
recomputable via `sha256sum <evidence>`; artifacts carry full digests).
Executed gates: 100 Rust tests, 10+4 TS tests, fmt/clippy `-D warnings`
clean, release build, replay determinism, 30-min performance run, RLS
isolation on disposable PostgreSQL 16 — all green in this environment on
2026-10-23.

| Section | Title | Status | Evidence | Hash |
|---|---|---|---|---|
| 1 | Mission | DONE | README.md §What was built; sensor lib.rs (no Agent dependency anywhere) | sha256:202ef418e9b8371f / sha256:f9b2edd743f5a5f6 |
| 2 | Project Context | DONE | CURRENT_INTEGRATION_BOUNDARY honored; permissive OpenAPI not reused as contract | sha256:f0ad10db62edcf91 (strict contracts instead) |
| 3 | Current Integration Boundary | DONE | No current file modified (manifests 113/113+61/61 re-verified); consumers referenced only | RUN_AND_TEST.md §2 sha256:784bd0460f5141cc |
| 4 | Team Ownership | DONE | sensor/adapters/normalization/queue/detections/fixtures/perf all in this return | tests/README.md |
| 5 | In Scope | DONE | Zeek conn/dns/ssl + PCAP replay + passive assets + 4 detections + optional correlation; IPFIX PARTIAL w/ plan | adapters/zeek/README.md; adapters/ipfix/README.md sha256:e01d08c0c165cdef |
| 5.1 | Live Mode (`--watch`) — live addendum | DONE | notify-based tailer w/ rotation; streaming pipeline (batch-identical bytes, asserted); sliding-window detections (episode dedupe, batch-equivalent ids); 1s/100-record batching to backend or local sink; evidence-gated health (degraded 60s / offline 300s); heartbeat + JSON stats ticks; clean SIGINT shutdown; 15 unit + 5 integration tests | src/live/* (orchestrator sha256:05d3bcaacdf65bd6); tests/live.rs sha256:37072920d04ea201 |
| 6 | Explicitly Out of Scope | NOT APPLICABLE | Nothing forbidden was built (no DPI/decryption/containment/Agent dependency) | SECURITY_PRIVACY_BOUNDARIES.md §10 sha256:daf8a5c38854e941 |
| 7 | Architecture | DONE | adapters→normalizer→queue→API→scoped PG→detection implemented end-to-end | sensor src tree; backend-integration/src |
| 8 | Existing Components to Reuse | DONE | EntityScope/enums mirrored unchanged; RLS predicate reused verbatim; DetectionEvidenceV1 referenced not forked | contracts-used/detection-evidence-v1-contract.ts (byte-identical copy) |
| 9 | Existing Components Not to Modify | DONE | Zero sealed files touched; re-verified post-work | sha256sum -c both manifests (113/113, 61/61 OK) |
| 10 | Shared Contracts | DONE | Scope/RFC3339/truth/provenance/quality semantics carried 1:1 into types | contracts/mod.rs sha256:f0ad10db62edcf91 |
| 11 | New Contracts | DONE | 8 contracts as Rust structs + TS types + validators; envelope schema added (additive proposal) | contracts/mod.rs; contracts.ts sha256:69bfcb653a0201f8; envelope schema sha256:c13018380b766246 |
| 12 | Capability Model | DONE | insideer.network + 8 capabilities + optional correlate | CAPABILITY_MANIFEST.json sha256:efb519e82ce86c72 |
| 13 | Identity / Entity Semantics | DONE | observationId/flowId per spec (scope+sensor+proto+endpoints+window+uid); MAC-first assetId; separate claims | normalization/identity.rs sha256:0288f1d8f4c0ab53 |
| 14 | Data Flow | DONE | parse→validate→identity/dedupe→queue→batch→transaction→query; malformed quarantined bounded | adapters/zeek.rs + storage/queue.rs |
| 15 | Source/Provider Design | DONE | conn/dns/ssl + pinned replay; IPFIX NOT IMPLEMENTED (plan); endpoint optional enrichment only | adapters/zeek.rs sha256:322e022a59ded3dd; adapters/replay.rs sha256:b0d5c8e5bd5faec4 |
| 16 | Persistence Requirements | DONE (PROPOSED) | forward-only 001 extending starter: scoped tables, observed/ingested split, FORCE RLS, retention classes | migrations/001_insideer_network_PROPOSED.sql sha256:1e2d3b8586e59df4 |
| 17 | API Requirements | DONE (PROPOSED) | register/heartbeat/batch w/ per-item disposition; consumer lists; 10 closed codes; pageSize 1-250 | api.ts sha256:24dd951cd81d4cbb; openapi/network-proposed.json sha256:ed7acb90063d5df7 |
| 18 | Permissions / IAM Requirements | PARTIAL | existing permission names documented/reused in manifest; service-principal ingest modeled in migration; catalog addition needs IAM owner (§50) | CAPABILITY_MANIFEST.json; KNOWN_GAPS #7 |
| 19 | Tenant / Scope Requirements | DONE | credential scope authoritative; body scope must match exactly; app.* GUCs per tx; no cross-scope merge | validation.ts assertScopeMatch; repository.ts sha256:fe95ce533136070d |
| 20 | Health / Quality / Provenance | DONE | closed 10-state set; evidence-gated active; providerQuality block; provenance enum closed | runtime/health.rs sha256:1706d05f7ed8be56 (bonus C) |
| 21 | Error / Failure Semantics | DONE | per-record quarantine + bounded counters; dup = idempotent outcome; late/skew preserved+marked; retry/jitter/backoff; queue ceiling reported | storage/queue.rs sha256:8e5ce33949e198af; runtime/transport.rs sha256:fbe2e9614a46d81b |
| 22 | Security Boundaries | DONE | line/batch/field bounds; oversized rejected not truncated; fail-closed versions; no shell/plugin/payload paths | SECURITY_PRIVACY_BOUNDARIES.md §3-§4 |
| 23 | Privacy Boundaries | DONE | metadata-only types; no payload fields exist; reserved-only fixtures; retention classes declarative | SECURITY_PRIVACY_BOUNDARIES.md §1-§2 |
| 24 | Development Without Main Dashboard | DONE | fixture→adapter→canonical→validator→local ingest→detection runs with no Dashboard/PG/Agent | RUN_AND_TEST.md §3-§5 |
| 25 | Mock / Fixture Strategy | DONE | source/canonical/expected/negative fixtures incl. malformed/oversized/skew/dup; detection positive+negative YAMLs; pcap recipe | fixtures/** ; detections/*.yaml sha256:12ecf27b1dce7697 (pack) |
| 26 | Required Files/Folders | DONE | full return tree present (sensor-source, backend-integration, contracts-used/-proposed, adapters/*, fixtures/*, detections, tests/*, packaging, qualification, artifacts, all 7 docs + manifest) | this file + tree listing |
| 27 | Suggested Source Tree | DONE | crate follows runtime/adapters/normalization/detection/storage layout (assets/config/... added) | sensor-source/crates/insideer-network-sensor/src/ |
| 28 | Build Requirements | DONE | fmt/check/test/clippy -D warnings/release --locked all green on pinned toolchain | RUN_AND_TEST.md §3 sha256:784bd0460f5141cc |
| 29 | Runtime Requirements | DONE | supervised loop, bounded queue/memory, clean shutdown, restart generation, durable retry | runtime/supervisor.rs sha256:b89bad7fa8501eb7 |
| 30 | Configuration | DONE | strict JSON config; unknown version fails closed; sanitized example; secrets out-of-band | config.rs sha256:1962c9edbf9b83f1; packaging/config.example.json sha256:b4375155d706d1d9 |
| 31 | Unit Tests | DONE | 87 lib tests (was 72; +15 live-mode: tailer/rotation/carry, backpressure, sliding windows, live health, live config) | cargo test --lib (87/87) |
| 32 | Contract Tests | DONE | draft-2020-12 validation of canonical output vs PROPOSED schemas + closed-schema probes + shipped-defect pin | tests/contract_schemas.rs sha256:9ba6901f90009893 (6/6) |
| 33 | Integration Tests | DONE | exact-fixture normalization; replay determinism; batch dedupe in-scope; asset first/last; API pagination; evidence links; enrichment optional; reconnect drain; live tail = exact canonical bytes + live detection + rotation + health degrade/recover | tests/detections.rs; tests/live.rs sha256:37072920d04ea201; backend ingest.test.ts sha256:eb643fd9d8104c9a |
| 34 | Failure Tests | DONE | malformed/truncated/oversized/missing-field/negative-ts fixtures; corrupt queue tail; backpressure; drop-oldest counting; 429/500/timeout classification (unit); dup uid | fixtures/negative/*; storage/runtime tests |
| 35 | Performance Tests | DONE | ≥5,000/s × 30 min: 9M records, 423,196.7/s sustained, p95 2µs/p99 3µs, zero silent loss (asserted identity) | artifacts/perf-report.json sha256:d5ccddfc7a43f2fb; perf.rs sha256:b850dff53cd7320c |
| 36 | Live Qualification | PARTIAL | all deterministic gates green (DETERMINISTIC_BEHAVIORAL); NETWORK_LIVE recipe documented, lab not available | qualification/README.md sha256:0dbaa0e53f5e793d |
| 37 | Acceptance Criteria | DONE | exact-fixture bytes; malformed rejected w/ codes; no dup double-count; vendor shapes blocked at ingest; records valid w/o correlation; IP≠identity; pos+neg detections; RLS proof; stable pagination; evidence-gated health; no payload leakage | tests/** + rls.test.ts sha256:db63045bdabf57ed |
| 38 | Required Evidence | DONE | fixture+pcap hashes, pinned versions, adapter/schema/replay results, dedupe, RLS, API tests, detection pos/neg, perf report, queue/reconnect unit proof, binary/lockfile hashes | artifacts/ (binary.sha256 sha256:e39bd239bfee16bf, replay manifest sha256:9e15c625d1a7ebf9) |
| 39 | Required Deliverables | DONE | sensor source, adapters, contracts, manifest, backend interfaces/migrations, fixtures/generator, detection pack, tests/results, qualification docs, limitations, perf notes, boundaries, build metadata, README/changelog | full tree |
| 40 | Versioning | DONE | crate 0.1.0; contract 1.0-proposed; rule versions 1.0.0; capability IDs versioned; unknown versions fail closed | Cargo.toml; contracts; detection pack |
| 41 | Compatibility Rules | DONE | Agent-derived path untouched; new data carries explicit provider/source; unknown versions fail closed; correlation additive+nullable | SECURITY_PRIVACY_BOUNDARIES.md §6-§7 |
| 42 | Git / Branch / PR Expectations | NOT APPLICABLE | isolated handoff return (no shared repo branch here); PR-split plan in KNOWN_GAPS #5 | KNOWN_GAPS.md sha256:c2f03c86983065a9 |
| 43 | Forbidden Changes | DONE | none made: no Agent dep, no payload collection, no fake health, no causation claims, no auto-containment, no IAM/RLS weakening, no migration edits, no H13 touch | manifests re-verified; SECURITY_PRIVACY_BOUNDARIES.md |
| 44 | Known Risks | DONE | documented: NAT/DHCP, MAC scope, ECH/DoH visibility, warm-up FPs — reflected in conservative merges + explicit warm-up outcomes | detection/mod.rs + assets.rs |
| 45 | Future Integration | DONE (proposal) | sequence documented; route adaptation proposed as patches only, not applied | KNOWN_GAPS #5; api.ts handlers framework-free for later wiring |
| 46 | Future Work - NOT v0.1 | NOT APPLICABLE | nothing from this list implemented | — |
| 47 | Definition of Done | PARTIAL | deterministic+scoped+tested+hashes done; approval-gated items (contracts/authority sign-off, NETWORK_LIVE, EXACT_PACKAGE seal) remain by design | KNOWN_GAPS #1-#5 |
| 48 | Final Submission Checklist | DONE | every checklist row covered by sections above; IPFIX status explicit (§5/§15) | this document |
| 49 | Detection Pack v0.1 | DONE | 4 rules implemented w/ spec thresholds, MITRE mapping, exact evidenceIds, completeness, allowlist+warm-up as explicit outcomes; pos/boundary/neg fixtures | detection/*.rs (rare sha256:d133fe1fa224743d …) + tests/detections.rs 22/22 sha256:da0deb9f4c523a1c |
| 50 | Questions Requiring INSIDEER Approval | BLOCKED | 5 escalations open (schema defect wording, retention, DetectionEvidenceV1 mapping, module exposure, route patching) | KNOWN_GAPS.md BLOCKED items 1-5 |

## 5.1 Live Mode detail (live addendum)

- `--watch DIR`: notify(7)-based tailing of conn/dns/ssl.log with rotation
  handling (old file drained to EOF at the seam, new file read from offset
  0) plus a 250ms safety-pump so missed events cannot lose data. Partial
  lines (Zeek mid-write) are carried across reads — never dropped.
- Streaming pipeline reuses the UNCHANGED batch adapters; an integration
  test asserts live canonical bytes equal the batch expected fixture
  exactly (deterministic ingest clock), and the self-test SHA-256 values
  are unchanged from v0.1.
- Sliding windows per scope with per-rule retention (scan/dns 60s, beacon
  480s, rare-dest 900s); ticks every 250ms so detections fire within ~1s of
  the threshold. Episode dedupe matches batch fire-once semantics; a live
  test proves the live detection id equals the batch detection id for the
  same corpus. Allowlist/warm-up matches persist auditable
  provider_verified evidence records.
- Batching: 1s or 100 records (configurable) to the control plane
  (`POST /api/network/v1/observations/batch`, existing per-item
  dispositions + retry) or a local JSONL sink; backpressure throttles with
  a rate-limited warning and zero silent loss (queue cap + counted drops
  never occur by construction).
- Health: the SAME closed ten-state set; live thresholds (source 60s /
  ingest 60s for active; degraded after 60s of Zeek silence; offline after
  300s) choose among existing states only. Heartbeat POSTs every 10s with
  `runtimeState`. Stats: one JSON line per interval on stderr.
- Config: optional `live` block (unknown fields rejected, bounds fail
  closed); `configVersion` unchanged ("1"); truthState stays
  simulated/provider_observed with no silent upgrade.
- Dependency addendum: `notify = "7"` added (inotify-backed). `tokio` was
  NOT added: the transport (ureq) and queue are synchronous, so threads +
  notify's channel deliver the same behavior without rewriting the
  transport; `toml` not added (config stays JSON). Both recorded in
  CHANGELOG. Sensor SBOM regenerated (91 components).
- Verification: all 120 tests green (100 prior + 20 live), fmt/clippy
  `-D warnings` clean, release build, self-test hashes unchanged, replay
  determinism corpus digest unchanged (38c24261…), CLI smoke test with
  rotation + SIGINT verified.

## BLOCKED ITEMS

| # | Blocker | Proposed resolution | Escalates to (§50 question) |
|---|---|---|---|
| 1 | Shipped `network-common-v1.schema.json` rejects its own records (`Base.additionalProperties:false` + `allOf` under draft 2020-12) | Drop `additionalProperties` from `$defs/Base` only; record-level `unevaluatedProperties:false` keeps the set closed. Tests already validate against this minimal derivation and pin the defect. | Canonical-identity/contract semantics |
| 2 | Retention durations/jobs are proposals | Approve per-class durations; retention jobs as first backend PR | Retention |
| 3 | DetectionEvidenceV1 emission requires approved adapter | Approve the drafted NetworkDetectionV1→DetectionEvidenceV1 mapping; implement behind flag; validate with immutable parser | DetectionEvidenceV1 mapping |
| 4 | `network.workspace` exposure gated on registration+IAM | Approve registration path; manifest already encodes exposure conditions | Module-health exposure / capability catalog |
| 5 | Dashboard `/network` in-place adaptation forbidden | Approve provider-neutral repository; then route-patch PR series (handlers already framework-free) | API routes |

Additional PARTIAL items (credential issuance endpoints, baseline
aggregation job, hostname/MAC depth, SBOM sealing, NETWORK_LIVE lab run) are
detailed in KNOWN_GAPS.md §PARTIAL.

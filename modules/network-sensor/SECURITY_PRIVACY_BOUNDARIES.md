# SECURITY_PRIVACY_BOUNDARIES

Every boundary the handoff imposes, how this implementation enforces it, and
how the enforcement is tested. "Collected" always means metadata only.

## 1. Never collected — enforced structurally

| Forbidden class | Enforcement | Test |
| --- | --- | --- |
| Packet payloads | Adapters parse only Zeek JSON metadata fields; the record types have no payload field to populate. | Contract schemas reject unknown fields (`tests/contract_schemas.rs` probes); TS validators reject `vendorBlob` (`tests/unit/validation.test.ts`). |
| Decrypted TLS content | TLSObservationV1 carries SNI/cipher/cert metadata only; there is no field for plaintext and no decryption code anywhere. | Type surface + closed-schema probes. |
| DNS packet payloads | DNSObservationV1 carries query name/type/rcode/answers (strings) only; the pcap writer's DNS bytes exist solely to make Zeek emit metadata and are never persisted. | Contract tests + replay corpus inspection. |
| HTTP bodies / cookies / credentials / arbitrary headers | No field exists for them in any canonical record or the migration (`payload jsonb` holds the validated canonical record only). | Migration `CHECK (octet_length(payload) <= 65536)`; validators reject unknown keys at ingest. |

## 2. Collection minimization

- Zeek adapter reads a fixed allow-list of fields per log type
  (`ZeekConnRecord`, `ZeekDnsRecord`, `ZeekSslRecord` with
  `deny_unknown_fields`); vendor fields never pass unvalidated.
- Query-name bound is 253 chars, answers ≤64×512 bytes, per the schema.
- Synthetic fixtures use RFC 5737/3849 ranges and `.test` names only
  (`fixtures/**`, `detections/**`, pcap writer addresses).

## 3. Sensor input is untrusted (handoff §22)

- Line bound: 64 KiB default (`DEFAULT_MAX_LINE_BYTES`); oversized lines are
  **rejected and counted**, never truncated (`oversized_line_is_rejected_not_truncated`,
  `conn-oversized.log` fixture).
- Batch bound: 1,000 observations (envelope `maxItems`; TS validator).
- Field bounds at validation: lengths, ports 0-65535, array maxima, RFC3339
  timestamps, MITRE pattern.
- Parser time/memory bounded by line size; no decompression, no dynamic code
  or plugin download, no shell channel, no file-path ingestion from API
  input (config paths are local-only and operator-supplied).
- Unknown source schema/version fails closed (config
  `UnsupportedVersion`, `UNSUPPORTED_SCHEMA` API code, adapter
  `UnsupportedSourceVersion` for unpinned Zeek images).

## 4. Authentication and transport

- Sensor -> control plane over TLS (rustls; `https://` URLs). Credentials are
  service principals, not human sessions: hashed at rest
  (`sensor_credential.secret_sha256`), expiring (`expires_at > issued_at`),
  revocable (`state='revoked'`), last-use tracked.
- Failures map to precise health states (`authentication_failed`,
  `permission_missing`, `rate_limited`) — never a generic "offline".
- Production addresses/tokens never appear in examples
  (`packaging/config.example.json` uses `*.example.test` and reserved ranges).

## 5. Tenant/scope isolation

- Every canonical record carries exact tenant/org/environment; the API
  enforces `body scope == credential scope` (`assertScopeMatch`,
  `SCOPE_MISMATCH`), and per-record foreign-scope items are
  `permanent_rejection`s, never re-scoped.
- Database sessions set `app.tenant_id/organization_id/environment_id` per
  transaction; every customer-data table has ENABLE+FORCE RLS with the
  unchanged `insideer_scope_matches` predicate from migration 013.
- Tested: `tests/integration/rls.test.ts` proves FORCE RLS on all 7 tables,
  cross-tenant/org/env read denial, foreign-scope insert rejection (WITH
  CHECK), and fail-closed unscoped sessions (zero rows). RLS tests connect
  as a `NOSUPERUSER NOBYPASSRLS` role precisely so the check is meaningful.

## 6. Truthfulness (no fake healthy state)

- Health derives from evidence only: `active` requires a fresh source record
  AND a successful ingest inside the freshness window
  (`active_requires_both_source_and_ingest_proof`). Heartbeats alone can
  never claim active.
- Loss is always counted: queue overflow under backpressure counts pressure;
  drop-oldest counts `dropped_records`; corrupt spool tails count
  `corrupt_lines`; duplicates count `duplicate_count`/`DUPLICATE`
  dispositions. Zero-silent-loss is an asserted accounting identity in the
  performance harness.
- The 10-state sensor health set is closed and tested
  (`ten_states_form_the_closed_set`); its mapping into the 6-value contract
  `providerState` is documented in `runtime/health.rs` and total by test.
- Synthetic/replay data is labeled `truthState=simulated` +
  `collectionMode=replay/simulated` and can never be labeled live
  (`SensorConfig` rejects other truth states).

## 7. Correlation honesty

- Endpoint correlation is a separate record with method/window/confidence/
  state; temporal overlap alone is `correlated` at confidence 55,
  provider-asserted mappings are `provider_verified` at 95, multiple
  overlapping claims yield **no** record (ambiguous stays unmerged).
- Temporal correlation is never claimed as causation; no code path promotes
  IP coincidence to device identity (asset tests
  `separate_claims_never_merge_on_co_occurrence`,
  `conflicting_macs_on_one_ip_stay_ambiguous`).

## 8. Allowlists are evidence, not suppression

- Detection allowlists (approved destination/scanner/resolver/monitoring)
  and sensor warm-up produce explicit `Suppressed { reason, evidenceIds,
  matchedFacts }` outcomes that persist with their evidence — verified by
  five detection tests (`*_is_explicit_suppression`), never silent drops.

## 9. Artifact integrity

- Incoming package verified: `PACKAGE_MANIFEST.sha256` (113/113 OK) and
  `REFERENCE_SNAPSHOT_MANIFEST.sha256` (61/61 OK), re-verified after all
  work — zero sealed files modified.
- Replay determinism manifests, perf report, and binary/lockfile hashes in
  `artifacts/`; Zeek image pinned by digest in `packaging/zeek.version.txt`,
  and the replay adapter refuses non-pinned images.

## 10a. Live-mode boundaries (live addendum)

- Live tailing reads ONLY the three Zeek JSON logs; the watcher opens no
  other paths and ingests no packet captures live.
- Backpressure throttles reads and warns; records are never dropped to
  relieve pressure (queue send blocks; zero-silent-loss asserted in tests).
- Rotation drains the old log completely before switching — loss at the
  rotation seam is structurally excluded (test-pinned).
- Live records keep `truthState=simulated` unless the operator explicitly
  configures `provider_observed`; no code path upgrades the label.
- Heartbeats carry health counters only — no record content, no payloads.

## 10. Out of scope by design (handoff §6/§43)

No packet capture platform, DPI, TLS decryption, firewall replacement, NAC,
active response/containment, threat-intel platform, or endpoint Agent
dependency exists anywhere in this package.

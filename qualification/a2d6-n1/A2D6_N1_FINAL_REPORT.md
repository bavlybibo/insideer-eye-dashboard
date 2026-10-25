# A2D6-N1 static implementation closure

Execution: 2026-10-24 through 2026-10-25. State: PASS_STATIC_IMPLEMENTATION.
Independent Network Sensor 0.1.0 backend foundation only. No live Network
enablement, endpoint authority promotion, alert promotion or /network replacement.

## Source identity

Starting Dashboard: 1e3756675d010ce235776365afb9d03a03a90285.
Branch: integration/a2d6-network-backend. Final commit/tree/indexed manifest and
clean-worktree readback are bound after commit in the external dated N1 packet's
IMPLEMENTATION_IDENTITIES.json, avoiding a self-referential commit hash here.
All-path classification is in CHANGED_FILES.md. Original and reviewed derivative
Network identities have separate manifests; imported source never masquerades
as the unchanged qualified derivative.

| Identity | Value |
| --- | --- |
| Clean Network source | 166 files / 885453 bytes; 166/166 exact at import |
| Clean manifest SHA-256 | baf81ecef2ff446b66682ac1413a1484ba3c6dbf80963df768b590a00ebe053b |
| Reviewed integration source | 169 files; three N1 Rust bridge/test additions; eight repaired runtime files; two retained schema test formatting changes |
| Integration manifest SHA-256 | daecd1cabafd5310e1731f5008e60e59fd2aba4c63e25856c8f6bb7fb0e7e72c |
| Windows baseline | 19ed18f5b3e2ed2d9440c232a2752642c4d7d900; unchanged |
| Linux baseline | ca3311be1258e49bb90289b0b425920aa9e98051; unchanged |
| Authority / heartbeat / SessionPresenceV1 | 1.5 / 1.3 / 1.0; unchanged |
| Agent authority bundle | ab068641d2e107999881bd08e6787dad75042187ce0fd5bc74679eb909076c46 |
| Lockfiles | Dashboard and Network unchanged |

The fourteen Zeek .log files are exact deterministic fixture source, not runtime
logs. No target/dependency/cache/dist, DB dump, runtime credential, capture or raw
qualification output belongs in this checkpoint. Git preserves exact module bytes
and the index is checked against the derivative manifest before commit.

## Required results

| Field | Result |
| --- | --- |
| NETWORK CONTRACTS | PASS_STATIC; frozen corrected strict schemas; separate V2 source-generation transport profile |
| NETWORK SERVICE AUTH | PASS_STATIC; independent sensor-scoped hashed credentials, target SERVICE membership/grants, bootstrap/rotation/revocation |
| NETWORK IAM DELTA | Exactly network.observations.ingest and network.sensor.heartbeat; catalog 1.1.0; no role/generic credential grant expansion |
| NETWORK RETENTION | PASS_STATIC; absent/invalid per-class policy disables; bounded TTL/rows/logical bytes; receipts and auxiliary data charged |
| NETWORK INGEST API | PASS_STATIC; /api/network-sensor/v1/enroll, /heartbeat, /observations/batches; qualification-only |
| NETWORK MIGRATION SOURCE | 048, seven independent scoped tables; explicitly staged; deployed/readiness authority stays 047 |
| DATABASE MIGRATION APPLIED | NO |
| NETWORK RLS STATIC | PASS_DECLARATIONS; ENABLE/FORCE, exact scope predicates/FKs/indexes/grants; no role creation |
| NETWORK RLS LIVE | BLOCKED |
| SQL ENGINE SYNTAX / TRANSACTION LIVE | NOT_RUN / BLOCKED; no disposable parser or isolated DB available |
| NETWORK OBSERVATION IDENTITY | PASS_STATIC; scope/provider/sensor/epoch/stream/ordinal/source digest; retry/restart binding |
| FLOW / DNS / TLS INGEST | PASS_STATIC; Zeek metadata only; no payload, TLS decryption, IPFIX or endpoint inference |
| PASSIVE ASSETS | PASS_STATIC; Network observation truth, no verified managed endpoint identity |
| SENSOR HEALTH | PASS_STATIC; connectivity distinct from freshness/source/pressure/loss; simulated never healthy |
| QUEUE / BACKPRESSURE | PASS_STATIC; bounded durable spool, OS writer lock, exact receipts before ACK, conservative loss ledger, corruption fail-closed |
| FOUR DETECTIONS | PASS_DETERMINISTIC; rare destination, scan/rate, DNS failure burst, beacon; rule implementations unchanged |
| DETECTIONEVIDENCE ADAPTER | PASS_STATIC; explicit field classification, immutable originals; user-approved reason derivation; V1 unchanged |
| ALERT PROMOTION | DISABLED |
| PROVIDER SEPARATION | PASS_STATIC; AGENT_DERIVED / NETWORK_SENSOR / CORRELATED remain distinct |
| ENDPOINT CORRELATION | PASS_STATIC_CORRELATED_ONLY; scoped evidence/window/confidence; no device/user/process authority |
| CURRENT /network REGRESSION | PASS_SOURCE_AND_STATIC; original routes/provider code untouched; no live browser proof claimed |
| AGENT_DERIVED REGRESSION | PASS_STATIC; endpoint-derived source unchanged; convergence and retained controls |
| LINUX L1 REGRESSION | PASS_STATIC; 26 Dashboard L1 controls retained; 17 exact producer-contract controls; Linux source untouched |
| WINDOWS REGRESSION | PASS_STATIC; 937/937 exact-source convergence; 23 commands/authority/process/SessionPresence/File Policy preserved; no new native qualification claim |
| SCHEMA TESTS | Retained Rust 8/8, including 49 schema cases; seven-record adversarial Dashboard matrix PASS |
| BACKEND TESTS | Retained validator 10/10; new N1 Dashboard 32/32; Rust all-target 133/133, zero ignored |
| DASHBOARD TESTS | 318/318, zero failed/skipped |
| TYPECHECK / LINT / QUALITY | PASS |
| IAM / SUPPORT / FILE POLICY / A2D5 REGRESSIONS | PASS |
| BUILD | PASS; Node 22.16.0/npm 10.9.2, existing development configuration profile, optimized build; no server/DB started |
| DOCKER | BLOCKED_ENGINE_UNAVAILABLE; not started/installed |
| DATABASE LIVE | BLOCKED_ISOLATED_DATABASE_REQUIRED |
| NETWORK LIVE | NOT_RUN |
| SPAN/TAP LIVE | NOT_RUN |
| P0 FOUND / FIXED / REMAINING | 3 / 3 / 0 static |
| P1 FOUND / FIXED / REMAINING | 16 / 16 / 0 static |
| IMPLEMENTATION CHECKPOINT | Local branch checkpoint/a2d6-network-backend-implementation-ready-2026-10-24 |
| SOURCE WORKTREE CLEAN | Required and read back in external post-commit identities |
| A2D6-N1 | PASS_STATIC_IMPLEMENTATION |
| READY FOR NETWORK DB QUALIFICATION | YES, once an isolated DB is explicitly approved; 048 remains staged until that work |
| READY FOR NETWORK LIVE QUALIFICATION | NO |
| READY FOR PROVIDER-NEUTRAL /network UI | YES for the backend/internal read seam; no UI implementation or live readiness granted |
| NETWORK SENSOR PRODUCTION READY | NO |
| WINDOWS / LINUX AGENT MODIFIED | NO / NO |
| A2D6-L1 CHECKPOINT MODIFIED | NO; L1 remains PARTIAL_ENVIRONMENT_BLOCKED |
| A2D5.5 BASELINE MODIFIED | NO |
| MAIN / HISTORICAL SNAPSHOTS / H13 MODIFIED | NO / NO / NO |
| FINAL RELEASE TAG CREATED / REMOTE PUSH | NO / NO |

## Exact producer binding

Actual Rust serialization -> actual Dashboard schema/handler/services with an
in-memory transaction port -> actual Rust durable receipt acknowledgement PASS.
No endpoint Agents are present; retry inserts once. This is synthetic contract
evidence, never PostgreSQL transaction or live network proof.

Fixture SHA-256: 91a07dfe4b75b211daa57dfc6e6fe59b0bfa6ee94a033692ea427fbbbcc4fac2.
Receipt SHA-256: 394b127cf4a4a26736802fdfab61626715d38c6fd40aed0c5f2dbf6f78b33239.
V2 observation ID suffix:
541693ffcbc4f59bfa75940de93abb27370902e16011a75cf84d240ff3c0052a.

## Residual risks and evidence boundary

Findings and all live dependencies are in A2D6_N1_FINDINGS.md. Original adapter
approval is in ADAPTER_MAPPING_DECISION.md. External dashboard-closure and
network-static-final packets preserve gate/log hashes and prior failed attempts.
Post-commit identities bind exact tree, tracked-source manifest, protected refs,
lockfiles and final clean status. No self-referential hash is embedded here.

RustSec: zero known vulnerabilities, two unsuppressed unmaintained notices
(instant RUSTSEC-2024-0384, unsafe-libyaml RUSTSEC-2024-0449). No lock change or
warning suppression. Native crash/power-loss, DB privileges/transactions/expiry,
capture/reconnect and real source-generation lifecycle remain unqualified. Queue
corruption requires controlled recovery; shutdown has bounded attempts/batches,
not a proven wall-clock SLA. Legacy backend workers are unregistered; the N1
bridge is a static foundation, not live capture enablement. Supplied benchmark
is only DETERMINISTIC_PIPELINE_BENCHMARK. STOP after this implementation checkpoint.

# A2D6-N1 findings and closure evidence

Scope: independent Network Sensor 0.1.0 backend foundation. Findings are fixed
within static/deterministic scope. Aggregate gates pass; local checkpoint
identity and final inclusion review are recorded externally. DB/RLS/transaction
live proof remains blocked.

| ID | Priority | Surface / evidence | Root cause | Fix | Verification | Live dependency / residual risk |
| --- | --- | --- | --- | --- | --- | --- |
| N1-001 | P0 | Offline/unknown-reason mapping fails frozen V1 completeness parser | Proposal reasons differ from V1 derived rules | User-approved adapter-only derivation; retain original reasons/source; reject strengthening | Three adapter controls and actual V1 ID/hash/parser | Central evidence binding and alert promotion disabled |
| N1-002 | P0 | Proposed handlers trust injected authenticatedScope | No machine credential/SERVICE/sensor boundary | Independent hashed credentials, fresh target SERVICE authorization, exact scope/sensor; no generic/Agent/browser fallback | Auth, revocation, scope, direct-permission and zero-Agent controls | Actual IAM/RLS database enforcement blocked |
| N1-003 | P0 | Example storage lacks bounded retention admission | No per-class quota/TTL authority | Missing/invalid policy disables; scoped quotas include receipts and auxiliary rows | Retention and receipt-only quota controls | Physical DB overhead, capacity and expiry scheduler unqualified |
| N1-004 | P1 | Validator coerces booleans and requires optional flow duration | Reference validator/type diverges from corrected schema | Compile frozen schema dialect; reconcile optional duration locally; strict calendar/closed records | Seven-record matrix and retained ten controls | Reference handlers remain unregistered |
| N1-005 | P1 | Original v1 ID lacks generation/ordinal context | UID/time/tuple insufficient across restart/rotation | Separate transport profile; deterministic length-prefixed V2 identity; original V1 immutable | Generation/retry controls and exact Rust/Dashboard/Rust binding | Real capture generation lifecycle unqualified |
| N1-006 | P1 | Legacy flush removes records before receipt and bypasses spool | Durable helper separate from delivery | N1 durable bridge requires every exact acceptance before ACK; legacy workers unregistered | Seven delivery controls including actual Dashboard receipt | No automatic capture/backend; native crash/shutdown proof absent |
| N1-007 | P1 | Oversized DropOldest evicts prior items; rewrite errors ignored | Missing individual bound/I/O propagation | OS writer lock, fsync, bounds, durable loss ledger; corrupt/torn/I/O fail closed | Eight queue controls within all-target tests | Hardware durability unqualified; conservative loss overcount possible |
| N1-008 | P1 | Mutable bounded audit ledger and nested expiry transaction | Incorrect audit/pool ownership | Existing append-only audit in same transaction; one scoped pool; bounded expiry and safe credential cleanup | Repository binding, lifecycle and SQL static controls | Actual transactions/privileges blocked |
| N1-009 | P1 | Passive MAC becomes verified; IP/time correlation invents method and lacks scope | Passive evidence mistaken for endpoint authority | Stable-observed passive identity; exact claim scope/window; correlated confidence/method only | Rust passive/correlation controls, provider negatives, convergence | Correlation never proves endpoint ownership |
| N1-010 | P1 | Pending replacement outlives overlap; ACK lacks secret proof | Rotation transitions not deadline/proof-bound | Pending expires at overlap; fresh replacement proof and SERVICE grant; no old revoke without ACK | Rotation/deadline/wrong-secret controls | Real credential rollout/reconnect unqualified |
| N1-011 | P1 | Unfiltered read avoids detailed permission | Filter-dependent permission selection | Unfiltered/non-flow reads require evidence permission and exact scope | Denied unfiltered read makes zero storage calls | No operator API or /network provider switch |
| N1-012 | P1 | Timestamp-only paging skips tied rows | Cursor lacks identity tie-breaker | observedAt + V2 ID + sensor cursor with stable mixed ordering | SQL-port cursor binding and malformed-cursor controls | Actual query execution/performance blocked |
| N1-013 | P1 | Repeated passive identifier fails SQL conflict update | Duplicate auxiliary key within batch | Aggregate once; earliest firstSeen/latest source; deterministic ties | Repeated-asset SQL-port control | PostgreSQL upsert live blocked |
| N1-014 | P1 | Retained detection can appear complete after originals expire | Source completeness confused with current availability | Minimized capsules, scoped availability, capsule-only/unknown; complete degrades to partial without source mutation | Read/expiry projection and missing/ambiguous original controls | Actual TTL/hold execution blocked |
| N1-015 | P1 | Simulated health can satisfy healthy connectivity; Zeek-labeled simulated collection can claim observed truth | Collection mode omitted from truth validation | Explicit health states; simulation/replay collection must retain simulated truth in ingestion and adapter | Synthetic/observed/stale health and contradictory collection-mode negatives | No actual capture readiness proof |
| N1-016 | P1 | Audits classify all Rust/logs as forbidden, expect inline auth and old catalog | Ownership audits predate independent Network domain | Exact path/hash ownership; original 96-permission hash retained beneath exact +2; exact factory auth and OpenAPI coverage | Quality, source boundary and IAM gates | No blanket directory/auth/generic credential exception |
| N1-017 | P1 | Source-only 048 changes flat migration enumeration | Candidate source confused with deployed schema | Explicit staged list; 047 readiness/deployable head retained; unknown migration rejects | Staging/unknown controls and A2D5 readiness | Isolated DB qualification/promotion required |
| N1-018 | P1 | New schema absent from public-only grants/classification | Namespace not in deployment contract | Conditional existing runtime grants, public revoked, seven FORCE-RLS classifications, immutable record updates revoked | SQL static/FK/index/grant review | No SQL parser/engine proof; BYPASSRLS remains an external role boundary |
| N1-019 | P1 | NUL metadata cannot persist; string length uses UTF-16 | Storage/schema semantic gap | Reject NUL; code-point string bounds; safe integers | Unicode/NUL negatives | Not a general schema interpreter or arbitrary-precision wire domain |

Static totals: P0 3 found / 3 fixed / 0 remaining; P1 16 found / 16 fixed /
0 remaining; aggregate gates PASS. Environment blockers are
unrun proof, not silently closed findings.

## Source and preservation

Dashboard baseline: 1e3756675d010ce235776365afb9d03a03a90285.
Branch: integration/a2d6-network-backend. Clean import: 166 files / 885453 bytes,
manifest baf81ecef2ff446b66682ac1413a1484ba3c6dbf80963df768b590a00ebe053b.
Fourteen .log paths are immutable deterministic Zeek fixtures. Three N1 Rust
bridge/test files were added. Eight runtime files were repaired and two retained
schema test files formatted. All other imported source remains exact. A separate
169-file derivative manifest binds the reviewed implementation.
Two immutable handoff documents contain three explicit loopback test:test URL
examples. These were reviewed as documentation placeholders, not active runtime
credentials; the inclusion scanner recognizes only those exact hash-bound paths
and that exact placeholder. No example was used to connect to a database.

IAM delta: catalog 1.1.0; network.observations.ingest and
network.sensor.heartbeat only. Existing roles, 30-permission generic read
allowlist, operator permissions, Agent authority and DetectionEvidenceV1 unchanged.
No principal/membership/assignment, backfill or migration was executed.

## Evidence and execution notes

Rust tests named live/watch operate temporary synthetic files:
DETERMINISTIC_BEHAVIORAL, never Network live/SPAN proof. Supplied benchmark remains
DETERMINISTIC_PIPELINE_BENCHMARK. No PostgreSQL, Dashboard, packet or enterprise
throughput is established. Existing unit performance controls are not a new
advertised benchmark.

Initial failures remain external: stale ownership/catalog/API/schema-head audits,
Windows cross-drive dependency junction, then copied dependency directory naming.
Same pinned dependencies were copied into a conventional node_modules directory;
no dependency/lock changed and no unrelated UI code was modified. Harness scope
cloning and audit tuple assertions are test corrections, not product findings.
Inherited CRLF/trailing whitespace and final blank lines in immutable imported
documents/schemas are preserved to retain approved byte identity. They are not
new formatter fixes or a claimed whole-import git diff --check PASS. The new
Dashboard delta is checked separately; no source-manifest normalization is hidden.

RustSec: zero known vulnerabilities; two unsuppressed unmaintained notices:
instant 0.1.13 / RUSTSEC-2024-0384 and unsafe-libyaml 0.2.11 /
RUSTSEC-2024-0449. Advisory DB commit:
21d909e4c8bd4e14c7aea58bf980c881a0053ab1. Inherited serde_yaml deprecation remains.
These are maintenance risks for later productionization; no warning-free or
production-ready claim, hidden lock update or suppression is made.

## Remaining proof

DATABASE_LIVE = BLOCKED_ISOLATED_DATABASE_REQUIRED. RLS/transaction/SQL engine
execution, TTL/privilege behavior and capacity remain unqualified. 048 is staged
source only. Docker engine unavailable; not started/installed. Capture/SPAN/TAP,
real rotation/reconnect, clock loss, crash/power-loss and endpoint ownership
qualification are NOT_RUN. Queue ceilings are bounds, not hardware durability
certification. Corrupt spools fail closed and require controlled recovery.
Shutdown is bounded by caller batch budget and transport attempts/timeouts;
no shutdown SLA is claimed.

Windows/Linux source, L1/A2D5.5 checkpoints, snapshots, main and H13 remain unchanged.
/network and AGENT_DERIVED source paths remain preserved. No runtime/database was
started or altered; no runtime credentials or captures were stored.

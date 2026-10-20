# A2D5.5 Final Report

Date: 2026-10-21

## State

PRODUCT FEATURES ADDED: NONE

STARTING DASHBOARD COMMIT: runtime `048fec9658336d2e31a3e67379f441e88edbf934`; post-qualification docs `a33d6b130d9c0abda7ced27f2e5aa760827fc8ea`

FINAL DASHBOARD RUNTIME COMMIT: `f0fba6d0bb94d4e714214ee6d43c083caf20c982`

FINAL DASHBOARD TREE: `0f70342816baef8a7ebf96664cdcbe61d34eea3d`

FINAL DASHBOARD IMAGE: `sha256:eeda5de7b9c1b8fef125e4d4782c93e150efdfa5a503e6fb73d1c835c9837d09`

STARTING AGENT COMMIT: `f5ded3743f7fc077df9254288d4dbf845cdb2467`

FINAL AGENT COMMIT: `c249e0c26bd844fe71469cbe8d5771584cd7e6b4`

FINAL AGENT TREE: `13cf16516e57cfa50050f52319ebb027027de3d3`

AGENT PACKAGE IDENTITY: NOT ISSUED; fresh package required because Rust source and `Cargo.lock` changed.

P0 FINDINGS: 2

P1 FINDINGS: 6

P2 FINDINGS: 2 observations

FIXED P0: 2

FIXED P1: 6

REMAINING P0: 0

REMAINING P1: 0

## Acceptance matrix

| Area | State |
| --- | --- |
| CONTRACT DRIFT | PASS; 937/937 exact source, 6/6 compatibility, 86-feature parity |
| EVENT ORDERING | PASS; sequence, stale-state and monotonic cursor guards retained |
| IDEMPOTENCY | PASS; duplicate telemetry, command transitions, receipts and match identity remain bounded |
| RETRY BEHAVIOR | PASS; bounded backoff and permanent-failure separation |
| BACKPRESSURE | PASS; bounded queues/pools and explicit loss/recovery accounting |
| DB QUERY AUDIT | PASS at qualification scale; no pathological path or justified new index |
| RLS PERFORMANCE | PASS at qualification scale; no RLS weakening or pathological wait observed |
| DB CONNECTIONS | PASS; 14 sampled, 1 active, 8 idle, 0 long transactions, 0 lock waiters |
| TRANSACTION SAFETY | PASS; command/support/policy/receipt transitions retain atomic or compare-and-set boundaries |
| FRONTEND REQUEST DUPLICATION | PASS; no API storm; canceled prefetches classified |
| FRONTEND RENDER HOTSPOTS | PASS; 462-756 nodes, hydration defects closed |
| REALTIME COHERENCE | PASS by existing delta/cursor/support regression; no duplicate timeline behavior observed |
| STALE DATA | PASS; live/recent/stale/offline/unknown semantics preserved where contracted |
| ERROR HANDLING | PASS for exercised runtime and focused fail-closed tests |
| CACHE/TENANT SAFETY | PASS; scope remains in auth, repositories, RLS and realtime identity |
| PAYLOAD SIZE | PASS for measured matrix; approximately 31.8-61.6 KiB hard-navigation transfer |
| SERIALIZATION | PASS; no measured pathological JSON cost |
| AGENT CPU | Observed 0 CPU seconds in read-only point sample; not package-qualified evidence |
| AGENT MEMORY | 44.98 MiB working set, 57.42 MiB private in read-only point sample |
| AGENT HOT LOOPS | PASS static/regression review |
| AGENT CONCURRENCY | PASS static/regression review |
| MEMORY GROWTH | PASS bounded run; QA console 146.2 -> 144.9 MiB over 120 requests |
| TIMESTAMP ACCURACY | PASS; deterministic UTC hydration on corrected surfaces |
| NUMERIC PRECISION | PASS; string identity/bigint normalization retained |
| NULL/UNKNOWN SEMANTICS | PASS; Detection detail fail-closed and unknown is not healthy |
| PAGINATION | PASS existing keyset/cursor contracts; no duplicate/missing row defect found |
| SEARCH RACES | PASS existing cancellation/debounce boundaries; no stale overwrite observed |
| COMMAND STATE ACCURACY | PASS; dispatch, acknowledgement, result and verification remain distinct |
| PROCESS EXACT IDENTITY | PASS; PID plus observed start time, no PID-only fallback |
| FILE POLICY TRUTH | PASS; no exact copy/open/browser/user causality claim added |
| SUPPORT REGRESSION | PASS; resolved is not endpoint verified, internal notes remain private |
| OBSERVABILITY COST | PASS; no hot repeated error or unbounded log payload found |
| STARTUP TIME | Isolated container healthy/readiness 200 in approximately 9.3 seconds with 2-second polling resolution |
| ROUTE/BUNDLE WEIGHT | PASS; 130-route production build, largest measured route chunk about 28 KiB |
| BROWSER LONG TASKS | No pathological task measured; public-login task sample 75.4 ms |
| LOW RESOURCE PROFILE | PARTIAL P2 depth; responsive truth passed, no CPU/network emulation |
| CANCELLATION | PASS; only canceled navigation/prefetch requests observed |
| CONSOLE ERRORS | PASS; 0 on final 12-route desktop and 4-route mobile matrices |
| RESOURCE CLEANUP | PASS bounded navigation/soak observation; no multiplying listeners or RSS trend |
| SECURITY REGRESSION | PASS; RustSec clean, RLS/auth/audit preserved |

## Before / after metrics

- Contract convergence: crashed/stale 10-sensor assumption -> 937/937 exact-source PASS.
- Agent verifier: stale beta.3 acceptance -> exact beta.5, 6/6 PASS.
- RustSec: 2 vulnerabilities -> 0 after patched lockfile point releases.
- Browser: Detection crash and hydration errors -> 0 console errors on exact final image.
- Readiness: enabled flag alone could imply authority -> requires active scope-matched account.
- Bounded Dashboard RSS: 146.2 MiB start -> 144.9 MiB finish.

## Qualification

DASHBOARD TESTS: 256/256 PASS

AGENT STATIC GATES: fmt PASS; check PASS; strict Clippy PASS; 1036/1036 contracts; 22/22 authority; 40/40 regression; 20/20 provider; RustSec PASS

AGENT NATIVE TESTS: 164/168 on current unelevated host; 4 environment failures; no 168/168 claim

BUILD: PASS

DOCKER: PASS

A2D5.5: PASS

A2D5: PARTIAL

NON-WINDOWS QUALITY WORK REMAINING: no known P0/P1; optional P2 production-scale, low-resource and extended-soak depth only

SAFE WINDOWS HOST: NO

READY FOR WINDOWS FINAL QUALIFICATION: YES

SOFTWARE_PRODUCTION_CANDIDATE_QUALIFIED: NO

SIGNED_PRODUCTION_DISTRIBUTION_READY: NO

PRODUCTION_DEPLOYMENT_AUTHORIZED: NO

MAIN MODIFIED: NO

A2D4/P0/PRE-WINDOWS SNAPSHOTS MODIFIED: NO

H13 MODIFIED: NO

No final A2D5 tag was created.

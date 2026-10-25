# A2D5.5 Finding Register

Date: 2026-10-21

## Closed P0

| ID | Surface | Problem, evidence and root cause | Fix and qualification | Before / after | Residual risk |
| --- | --- | --- | --- | --- | --- |
| A2D55-001 | Dashboard readiness/auth | Readiness could report authentication ready when break-glass was enabled but no active account matched the configured tenant scope. The qualification environment had `env_qualification` account scope without a matching registry. | Readiness counts usable scope-matched accounts; strict config rejects unmatched active accounts; qualification initializer emits the matching registry. Focused tests, Docker readiness 200 and authenticated browser PASS. | False-ready possible / fail-closed scope truth | OIDC external availability is still observed at authentication time. |
| A2D55-002 | Agent supply chain | Current RustSec data reported RUSTSEC-2026-0381 and RUSTSEC-2026-0382 for locked trust dependencies. | Point-updated only `webpki-roots` 1.0.9 -> 1.0.10 and `rustls-webpki` 0.103.15 -> 0.103.16. Check, Clippy, 40/40 and RustSec PASS. | 2 known vulnerabilities / 0 | Fresh package and Windows qualification required. |

## Closed P1

| ID | Surface | Problem, evidence and root cause | Fix and qualification | Before / after | Residual risk |
| --- | --- | --- | --- | --- | --- |
| A2D55-003 | Contract convergence | Audit parser hard-coded a 10-sensor Rust array and could not prove current Agent source. | Parse declared array length and compare exact current source. | Audit crash or mirror-only / 937/937 exact-source PASS | New semantic sensors still require reviewed parity metadata. |
| A2D55-004 | Feature parity | `session_presence` was classified unsupported although beta.5 implements and advertises it. | Added canonical sensor and read-only requirement rows; regenerated 86-feature matrix. | False unsupported / current bounded capability represented | Windows-native proof remains pending. |
| A2D55-005 | Agent verifier | Dashboard compatibility accepted a stale beta.3 prefix. | Require exact beta.5 and update smoke assertion. | Stale generation check / 6/6 PASS | Future version advances must update both authorities. |
| A2D55-006 | Agent static quality | Qualification-only symbols were compiled into default builds, failing strict Clippy as unused. | Added narrow `qualification-lab` cfg guards and regenerated source map. | strict Clippy FAIL / PASS | Windows feature compilation still requires safe-host package gate. |
| A2D55-007 | Detection Lab | Empty rule sets made `undefined === undefined` true and then dereferenced null detail. | Typed detail parser plus explicit `detail?.rule` guard. | Runtime error boundary / clean empty-state render | Malformed API detail now surfaces an actionable fetch error. |
| A2D55-008 | Frontend hydration | Locale/time-dependent rendering caused React error 418 on Entity Graph, Agents, Incidents, Endpoint Control and Alerts. Alerts also used `Date.now()` during render. | Canonical UTC formatting and server-supplied queue reference time. | Hydration errors / 0 console errors on final desktop/mobile matrices | Remaining legacy locale renderers should be fixed when discovered on exercised routes. |

## P2 observations

| ID | Surface | Observation | Decision |
| --- | --- | --- | --- |
| A2D55-009 | Frontend navigation | Hard route changes cancel Next prefetch fetches (`net::ERR_ABORTED`, `canceled=true`). No non-canceled failure or stale overwrite occurred. | No code change; expected cancellation, retain monitoring. |
| A2D55-010 | Environment depth | Full low-resource emulation, production-scale data and multi-hour browser/Agent soak were unavailable. Bounded route, DB, idle and one-minute memory evidence found no defect. | Deferred P2 qualification depth; not evidence of a P0/P1 defect. |

## Closure counts

- P0 found: 2; fixed: 2; remaining: 0.
- P1 found: 6; fixed: 6; remaining: 0.
- P2 observations: 2; neither warrants speculative product change.
- P3 work: none performed.

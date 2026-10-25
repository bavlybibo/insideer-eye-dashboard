# A2D6-N2 findings

State: PASS_STATIC_UI. UI/read-model implementation readiness only.
Baseline: 9aa562f7a8c4e3ea9b85dcd88d5bdd69ec8434b8.
Authority 1.5, heartbeat 1.3 and SessionPresenceV1 1.0 remain unchanged.

P0 found/fixed/remaining: **1 / 1 / 0**.
P1 found/fixed/remaining: **10 / 10 / 0**.

| ID | Priority | Surface/evidence | Root cause | Fix/verification | Live dependency |
| --- | --- | --- | --- | --- | --- |
| N2-001 | P0 | Stored Network identity includes private SERVICE/credential binding | Persistence DTO is not a public read contract | CLOSED: whitelist scoped projection, immutable identity/content checks, per-kind permission denial and privacy tests | DB/RLS remains blocked |
| N2-002 | P1 | Endpoint paths had implicit provenance; shared copy assumed live Native Agent/PostgreSQL | Single-provider presentation | CLOSED: producer-owned AGENT_DERIVED; NETWORK_SENSOR/CORRELATED remain distinct; explicit source details and mixed browser fixture | Independent provider not live qualified |
| N2-003 | P1 | Empty listeners claimed source available/observed-zero | Empty result confused with availability proof | CLOSED: empty context preserves unknown availability; canonical unknown/no-results distinction and browser failure states | No source-health authority invented |
| N2-004 | P1 | Initial layout failed canonical CSS/table ownership; 390px browser overflow | Custom table and unbounded visually-hidden label geometry | CLOSED: canonical DataTable/Button/DataState, existing utilities, relative bounded desktop wrapper; R13 and all five browser widths PASS | Deterministic UI only |
| N2-005 | P1 | Unbounded/malformed provider collections could invalidate another provider | Missing independent read boundary guards | CLOSED: independent bounds, allSettled reads, per-record rejection and safe legacy-context suppression; negative tests PASS | No SQL performance claim |
| N2-006 | P1 | Browser could not resolve exact Source filter label | Select options polluted implicit accessible name | CLOSED: explicit Source/Category accessible labels; filters exercised at all widths | Browser verified |
| N2-007 | P1 | Tab escaped TLS modal in Chromium | Native modal alone did not provide required focus containment | CLOSED: explicit Tab/Shift+Tab wrapping; Escape/close and invoker focus return browser verified | Tested Chromium, no blanket accessibility certification |
| N2-008 | P1 | Quality failed after moving endpoint overview and growing a large service type | Audit ownership path stale; type pushed existing hotspot budget | CLOSED: audit follows real server composition and original User360 mapping; focused type extraction, no ceiling increase | Full quality and convergence PASS |
| N2-009 | P1 | Flow category could hide endpoint connections after source filter | Network flow and endpoint socket are distinct kinds | CLOSED: explicit endpointState permits connection view inclusion without relabeling provenance; service/query tests PASS | Windows/Linux semantics preserved |
| N2-010 | P1 | Original observation IDs alone could connect different source generations | Related-ID links lacked private generation resolution | CLOSED: exact scope/sensor/source-generation grouping and unique ID resolution; unresolved links omitted; public DTO excludes generation internals | No inferred endpoint pivot |
| N2-011 | P1 | Final browser console reported duplicate Source keys in flow details | Flow fact label collided with provenance label | CLOSED: Source address / port and Destination address / port labels; unique rendered-label test and zero-error final browser run | Browser verified |

## Qualification and evidence boundaries

Pinned Node 22.16.0 / npm 10.9.2: all 12 Dashboard gates PASS. Unit tests:
345/345, including 27 N2 tests, existing N1/L1 controls, IAM and legacy regression.
Typecheck, lint, quality (navigation/accessibility/architecture), IAM OIDC,
contract convergence, File Policy, A2D5 P0/P1, Support and production build PASS.
No acceptance ceiling, frozen baseline hash or source-authority contract changed.

The unchanged actual N1 producer handler was rerun with the retained Rust-generated
synthetic fixture: exact V2 observation ID and idempotent retry PASS. The actual L1
Dashboard contract/serialization readback passed 17/17. Neither Agent nor Network
Rust source changed; native qualification was not rerun or represented as new N2
proof. Network import remains the 166-file clean source plus the exact reviewed
169-file N1 derivative. Lockfiles and authority bundle remain unchanged.

Browser state: PASS_ISOLATED_DETERMINISTIC_BROWSER, 32/32 checks, zero console/page
errors. Actual N2 components and canonical styles ran in a separate loopback-only
Next application with in-memory fixtures and no database. Overview at 1920, 1440,
1280, 1024 and 390; all record kinds/details, source filters, stable paging/search,
six subviews, dark/light, modal keyboard behavior and 13 provider/failure states
were exercised. Related detection and authoritative Agent pivots were checked;
correlations/passive records expose no inferred endpoint link. Desktop, light TLS
dialog and mobile correlation screenshots were visually inspected.

This is not an authenticated product-runtime or live provider qualification.
No production fixture flag, auth bypass, enrollment, credential editor, capture,
API polling, database URL or independent Network enablement was added. Migration
048 remains STAGED_SOURCE_ONLY / NOT_APPLIED; deployed schema readiness stays 047.
Database live and RLS live: BLOCKED_ISOLATED_DATABASE_REQUIRED. Network live and
SPAN/TAP: NOT_RUN. Alert/incident promotion: DISABLED. Docker engine was unavailable;
it was not started or installed. Production readiness is not claimed.

External evidence (not committed): dashboard-final/dashboard-gates.json and gate
logs; browser-final/BROWSER_QA.json and synthetic screenshots; PERFORMANCE.json;
contracts/PRODUCER_CONTRACT.json; contracts/LINUX_CONTRACT.json; source-review source
gate/manifest; preserved-ref records; COMMITTED_TREE_MANIFEST.txt,
COMMITTED_SOURCE.sha256 and IMPLEMENTATION_IDENTITIES.json. Identity records bind
the final commit/tree, unchanged worktrees/refs and evidence hashes without a
self-referential commit value in this source document.

## Execution notes and residual limitations

Failed initial gate/browser attempts remain external for traceability. An adapter
rejection assertion initially selected the first sorted detection instead of the
designated rare-destination fixture; the harness was corrected. This harness
error is not counted as an additional product finding.

Bounded local rendering and filter timing are synthetic measurements, not SQL,
ingest throughput or production latency proof. The default independent read port
returns disabled/not-configured until a separately qualified scoped provider is
installed; N2 intentionally does not read staged 048 tables. No unresolved static
P0/P1 remains. Database qualification can proceed only with a separately approved
isolated environment. Combined provider qualification may proceed on this static
foundation; live Network qualification remains not ready.

Local checkpoint after acceptance:
checkpoint/a2d6-network-workspace-implementation-ready-2026-10-25.
No main promotion, remote push or final release tag. N1, L1, A2D5.5, A2D5, A2D4,
H13 and both Agent repositories remain preserved. Stop at N2.

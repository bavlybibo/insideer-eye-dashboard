# A2D6-N2 changed-file classification

37 reviewed paths. No lockfile, migration, frozen contract, Network Rust, Agent, runtime configuration, database, credential or qualification-log change. The imported Network source and all prior qualification records remain unchanged. Synthetic browser output and identity receipts stay external.

| File | Classification | Purpose | Authority impact | Verification |
| --- | --- | --- | --- | --- |
| docs/specs/2026-10-25-a2d6-network-workspace.md | DECISION_AND_ACCEPTANCE_RECORD | Scope, findings or reviewed file classification | Static implementation readiness only | Evidence and preservation readback |
| qualification/a2d6-n2/A2D6_N2_FINDINGS.md | DECISION_AND_ACCEPTANCE_RECORD | Scope, findings or reviewed file classification | Static implementation readiness only | Evidence and preservation readback |
| qualification/a2d6-n2/CHANGED_FILES.md | DECISION_AND_ACCEPTANCE_RECORD | Scope, findings or reviewed file classification | Static implementation readiness only | Evidence and preservation readback |
| src/app/(platform)/network/assets/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/connections/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/domains/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/events/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/investigations/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/app/(platform)/network/sensors/page.tsx | AUTHORIZED_ROUTE_COMPOSITION | Existing Network route and RBAC retained; shared server composition | No new route, auth bypass or write | Navigation, build and browser |
| src/features/network-live/live-network-view.tsx | ENDPOINT_CONTEXT_CONTINUITY | Add explicit provenance or embedded existing context | Existing endpoint grouping and pivots preserved | Regression, convergence, browser |
| src/features/network-workspace/endpoint-network-overview.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/network-workspace/network-workspace-page.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/network-workspace/network-workspace.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/network-workspace/observation-detail.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/network-workspace/observation-ledger.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/network-workspace/provider-state.tsx | READ_ONLY_PRESENTATION | Canonical UI, original endpoint overview, source filters/details/status | No independent endpoint authority or promotion | Render, keyboard and browser matrix |
| src/features/soc/process-destination-field.tsx | ENDPOINT_CONTEXT_CONTINUITY | Add explicit provenance or embedded existing context | Existing endpoint grouping and pivots preserved | Regression, convergence, browser |
| src/lib/network-workspace/compose.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/lib/network-workspace/endpoint-provenance.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/lib/network-workspace/network-facts.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/lib/network-workspace/project-endpoint.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/lib/network-workspace/project-network.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/lib/network-workspace/query.ts | SCOPED_PUBLIC_PROJECTION | Bounds, whitelist, generation-bound links and stable local query | Source classes distinct; N1 adapter and V1 unchanged | N2 negative/privacy/order/identity tests |
| src/services/network-workspace/read.service.ts | READ_PORT_COMPOSITION | Independent settled reads and existing per-kind read permissions | Default Network disabled/not-configured; no staged DB access | Service failure and permission controls |
| src/services/operational-network.service.ts | ENDPOINT_PROVENANCE | Producer-owned source fields and focused type extraction | Endpoint-local observation semantics retained | Windows/Linux contract and regression |
| src/services/operational-views.service.ts | ENDPOINT_PROVENANCE | Producer-owned source fields and focused type extraction | Endpoint-local observation semantics retained | Windows/Linux contract and regression |
| src/types/network-workspace-read.ts | PUBLIC_TYPES | Explicit workspace DTO or moved endpoint type | No frozen schema or Agent contract modification | Typecheck, privacy and source gate |
| src/types/network/endpoint-live.ts | PUBLIC_TYPES | Explicit workspace DTO or moved endpoint type | No frozen schema or Agent contract modification | Typecheck, privacy and source gate |
| tests/fixtures/network-workspace.ts | DETERMINISTIC_TEST | Synthetic Windows/Linux/Network controls using actual source | No live or SQL claim | 345-test full unit gate |
| tests/network-workspace-loader.mjs | DETERMINISTIC_TEST | Synthetic Windows/Linux/Network controls using actual source | No live or SQL claim | 345-test full unit gate |
| tests/unit/network-workspace-n2-query-service.test.mjs | DETERMINISTIC_TEST | Synthetic Windows/Linux/Network controls using actual source | No live or SQL claim | 345-test full unit gate |
| tests/unit/network-workspace-n2-read-model.test.mjs | DETERMINISTIC_TEST | Synthetic Windows/Linux/Network controls using actual source | No live or SQL claim | 345-test full unit gate |
| tests/unit/network-workspace-n2-render.test.mjs | DETERMINISTIC_TEST | Synthetic Windows/Linux/Network controls using actual source | No live or SQL claim | 345-test full unit gate |
| tools/agent-0145-unified-integration-audit.mjs | OWNERSHIP_AUDIT | Follow actual moved endpoint User360 composition | Existing requirement retained, no lowered ceiling | Quality and convergence |
| tools/qualification/a2d6-n2-browser-app.mjs | ISOLATED_BROWSER_TOOL | External loopback fixture app and real browser acceptance runner | No product fixture flag, DB or live capture | 32 browser checks and full lint/quality |
| tools/qualification/a2d6-n2-browser-qa.mjs | ISOLATED_BROWSER_TOOL | External loopback fixture app and real browser acceptance runner | No product fixture flag, DB or live capture | 32 browser checks and full lint/quality |

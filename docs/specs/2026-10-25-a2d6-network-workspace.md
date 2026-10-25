# A2D6-N2 provider-neutral Network workspace

Status: PASS_STATIC_UI. Bounded implementation and isolated deterministic browser
qualification complete; database/RLS/live Network qualification remains blocked.
Baseline: 9aa562f7a8c4e3ea9b85dcd88d5bdd69ec8434b8.
Change class: D8, read-model truth/privacy and presentation; no persistence write.
Branch/worktree: integration/a2d6-network-workspace, created at exact N1 commit.
Rollback: immutable N1 implementation checkpoint, preserved before source edits.

## Problem and exact evidence map

The current /network overview is a server component containing endpoint socket
metrics, ProcessDestinationField, a connection ledger, listener list, process
summary and user-directory pivots. It calls getLiveNetwork and scoped directory
services. Connections/domains/events/assets/investigations/sensors subpages use
getLiveNetworkWorkspace -> endpoint snapshot + operational alerts + sensor states
and LiveNetworkView. The legacy graph/domain APIs aggregate endpoint observations;
they are not independent Network Sensor truth. Investigation details stay existing
operational-alert context. No independent UI read API exists or is required here.

buildLiveNetwork filters two canonical endpoint event types and self-noise; its
paths currently carry no explicit source class. Existing metrics/filters/grouping
remain endpoint-owned. The overview has no provider filter or observation detail;
the shared view has a local bounded table filter. Source/health copy assumes
Native Agents and live data. An empty listener result currently overclaims source
availability. Routes already have loading skeletons and recoverable error states.

N1 owns strict schemas, source generation IDs, static read projection, scoped
repository seam, independent health and the explicit V1 evidence adapter. Those
contracts, migration 048 (staged), deployable schema 047 and all Rust/Agent source
remain frozen. N2 needs a safe public DTO, not serialization of internal credentials,
SERVICE assignments, quota/audit data or unrestricted stored objects.

## Research and ownership

Read installed Next 16.3.8 page, Webpack and Playwright guides before code.
Pages remain server-authorized; interactive filtering/details live in focused
client components. No auth bypass or fixture switch enters product routes.
WAI dialog pattern: move focus into modal, contain keyboard focus, Escape closes,
return focus to invoker. WCAG Use of Color: provenance/status has readable text.
Use native dialog plus real keyboard/browser checks, not static-render claims.
Primary references: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ and
https://www.w3.org/WAI/WCAG22/Understanding/use-of-color .
R13 requires the single canonical DataTable and the two existing CSS files;
N2 uses those primitives and existing utility tokens without raising budgets.

## Behavioral contract

- GIVEN disabled/unregistered Network, WHEN /network loads, THEN the existing
  scoped endpoint socket data, grouping, metrics and pivots remain available;
  independent status explains disabled/not configured, never false healthy/zero.
- GIVEN deterministic independent records, THEN public projection explicitly
  carries NETWORK_SENSOR or CORRELATED, and endpoint paths AGENT_DERIVED.
  Similar IP/port/time records are not deduplicated across providers.
- GIVEN malformed/foreign-scope records or one failed provider, THEN reject that
  data or mark its provider unavailable without erasing another valid provider.
- GIVEN expired/absent evidence or rejected adapter, THEN detail remains partial
  or unavailable; no completeness, endpoint identity or alert action is invented.
- GIVEN simulation/stale/degraded/unknown health, THEN those limitations remain
  visible. HTTP connectivity does not imply fresh healthy capture.
- GIVEN filter/sort/page changes, THEN stable composite source/identity ordering
  and bounded local pagination persist; no hidden polling/per-row requests.

## Invariants

Security/privacy: preserve existing page RBAC; independently gate sensor metadata
with existing connection/sensor/evidence reads. Exact tenant/org/environment checks
precede public projection. Whitelist metadata fields; no internal identity or
secrets, packets or plaintext. Fixture runtime is separate loopback/in-memory.

Truth: literal source classes owned by producers, never inferred from missing
fields/event/IP. Endpoint context remains endpoint-local. Passive assets stay
observed assets. Correlation exposes confidence/evidence/window but grants no
endpoint pivot unless separate authority exists; N2 invents none. Four existing
detections read-only; adapter and V1 frozen; alert/incident promotion disabled.

Persistence/recovery: no SQL/migration/database writes; no new cache or retention
editor. Disabled ordinary Network never queries staged 048. No live Network
enablement. Provider reads have bounded results and settle independently.

UI/accessibility: one coherent workspace, restrained textual source labels,
conditional independent sections, semantic loading/empty/error states, keyboard
details/filter/page controls, visible focus, tables scroll inside bounded regions.

Qualification: Windows/Linux/H13/main/history/N1/L1/A2D5.5 untouched. Original
166-file import and 169-file derivative stay exact. Browser checks at 1920,1440,
1280,1024,390 only in isolated deterministic runtime; no DB/network-live claim.

## Implementation and qualification plan

1. Add public read types, explicit endpoint provenance, bounded scoped projection,
   evidence/health presentation and independent provider state composition.
2. Add scoped server page composition with existing permissions, read-only ports
   and default-disabled static Network source. Preserve endpoint repositories.
3. Extract existing overview as an endpoint-owned view; shared workspace adds
   provider/category filtering, bounded stable ordering and source detail. Keep
   existing subpage/alert routes and endpoint pivots; no administration controls.
4. Add deterministic mixed Windows/Linux/Network/correlation fixtures, malformed
   and partial failure controls, actual component/static and service tests.
5. Run isolated browser application using actual components/styles at all five
   widths; exercise all record kinds, filter/order/detail/keyboard/error states.
   If safe runtime unavailable, mark browser blocked honestly.
6. Run pinned Dashboard/N1/L1/IAM/Support/File Policy/A2D5/a11y/navigation/build
   gates; review privacy, stable paging and no additional data requests.
7. Record findings, changed paths, manifests, exact commit/tree and preserved refs.
   Only then create local checkpoint/a2d6-network-workspace-implementation-ready-2026-10-25.
   No release tag, main promotion or automatic next milestone.

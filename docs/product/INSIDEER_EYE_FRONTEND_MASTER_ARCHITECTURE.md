# INSIDEER EYE Frontend Master Architecture

Status: Phase 0 reviewed; Wave 1 and Wave 2 implementation contract  
Scope: frontend presentation and interaction only  
Qualification: dashboard remains NOT QUALIFIED  
Semantic authority: D1 exact-instance response, D2 DetectionEvidenceV1 integration, and D3 alert/evidence workflow are immutable inputs

## Product Position

INSIDEER EYE is a security operating system organized around a single operating sequence:

`OBSERVE -> UNDERSTAND -> VERIFY -> DECIDE -> RESPOND -> PROVE`

The product must not imitate another vendor's shell. Current market products establish an expected baseline of entity-centered investigation, causal stories, analyst queues, evidence pivots, and in-context response. INSIDEER EYE differentiates by making the limits and lineage of every important claim visible: detection-time provider truth, current operational truth, completeness, provenance, response readiness, and verified response outcome.

## Non-Negotiable Truth Rules

1. Detection-time truth and current truth are separate facts and may never be visually merged.
2. DetectionEvidenceV1 is immutable analytic evidence. Governed artifacts and command receipts remain separate records.
3. An exact process target requires PID plus observed start time. PID-only response is read-only.
4. A response is successful only when the backend and endpoint verification state support that claim.
5. Missing, legacy, degraded, unavailable, simulated, and not-collected are first-class states, not empty presentation gaps.
6. Relationships are drawn only when the backend represents the edge.
7. Frontend context may preserve route, entity, time, and evidence references; it may not create new backend authority.

## Shared Experience Architecture

### Truth Bar

A compact, reusable horizontal status field for only the truth dimensions relevant to the current surface. Supported dimensions are provider state, evidence integrity, completeness, freshness, current state, and response readiness. Values are explicit text plus semantic tone; color is never the only signal.

### Dual-Time Truth

Paired `AT DETECTION` and `NOW` regions. Historical values remain frozen and source-bound. Current values are separately observed and timestamped. If either side is unavailable, the unavailable side stays visible with a truthful reason.

### Evidence Provenance

A compact lineage affordance that can expand through the real chain available on a page:

`Provider -> Source event -> Canonical event -> Detection evaluation -> DetectionEvidenceV1 -> Alert -> Decision -> Response -> Verified receipt`

Missing stages are labeled, not bridged visually.

### Response Readiness

A preflight matrix with these checks when represented by backend state: target, authority, capability, current observation, policy, approval, evidence, and freshness. The aggregate label is one of `READY`, `BLOCKED`, `APPROVAL REQUIRED`, `STALE TARGET`, or `UNVERIFIED`. The matrix explains every blocker before an action is offered.

### Decision Graph

A relationship view for evidence-backed links among source, behavior, rule, evidence, entity, provider state, response target, and receipt. It is optional and must collapse to an honest linear provenance spine when the contract has no graph topology.

### Forensic Depth

Every major workflow supports three levels without discarding data:

- Level 1, Decision: immediate state, consequence, and next safe action.
- Level 2, Explanation: factors, relationships, completeness, and operational context.
- Level 3, Raw: identifiers, source events, hashes, counters, timestamps, configuration, and receipts.

### Density

Two analyst-facing display modes are retained:

- Comfortable: larger row rhythm, explanatory labels, and expanded summaries.
- Analyst Dense: compact table rhythm and tighter metadata while preserving all critical truth fields.

Density changes spacing, not meaning or field availability. It is persisted per scoped user through the existing experience preference store.

### Context Continuity

Navigation preserves lightweight investigation context with URL-safe query parameters where useful: origin route, selected entity, time range, and evidence reference. Context is presentation state only. A consistent right context rail exposes the selected object's identity, scope, owner, evidence links, and available pivots. Mobile collapses the rail into an explicit context drawer.

### Responsive Priority

- 1600/1440: full canvas, context rail, explanatory labels, and forensic affordances.
- 1280: retain primary canvas and rail; compress secondary labels.
- 1024: move context rail below or into a drawer; preserve truth, decision, and response state.
- 768: tables gain horizontal containment or priority columns; actions remain reachable by keyboard and touch.
- Mobile fallback: decision, truth, critical context, and response state survive before secondary metadata.

## Reviewed Route Map

### Access

#### `/login` - Governed Access Gateway [Wave 1]

- Mission: establish tenant-scoped identity and clearly separate normal OIDC access from audited break-glass recovery.
- Primary question: what identity path is available and what trust boundary will govern the session?
- Secondary questions: which organization, session policy, audit expectations, and recovery constraints apply?
- Current data: OIDC availability, provider label, tenant label, break-glass availability, return path, and SSO error state.
- Missing data: live IdP health, user-specific policy evaluation, and prior session history; none may be inferred.
- Primary actions: continue with the configured provider; optionally remember the normal provider session; open and submit break-glass with reason.
- Trust requirements: organization scope, Identity -> Session -> Policy -> Audit chain, short-lived break-glass truth, and error state.
- Signature: access trust chain with an operational sign-in surface, not a marketing hero.
- Hierarchy: available sign-in path; trust explanation and recovery boundary; authentication diagnostics.
- Responsive/failure: sign-in remains first in reading order at narrow widths; no-provider and callback errors remain explicit but subordinate to product identity.
- Differentiator: the login explains the governed action boundary the user is entering.

### Command

#### `/` - Security Command Center [Wave 1]

- Mission: direct the next analyst decision from current changes, weak evidence, active response, and system health.
- Primary question: what changed and what requires action now?
- Secondary questions: what is deteriorating, being investigated, response-ready, weakly evidenced, or operationally unhealthy?
- Current data: live situation metrics, recent endpoint events, provider state, navigation attention, and optional support queue.
- Missing data: historical trend series, active investigation ownership, cross-domain deterioration deltas, and response campaign state.
- Primary actions: open detections, endpoint control, analytics, support, devices, or policies.
- Trust requirements: observed timestamps, provider truth, source labels, and explicit zero/unavailable states.
- Signature: Operational Pulse with decision lanes and meaningful recent change, not static KPI cards.
- Hierarchy: active decisions and truth; evidence/fleet/change lanes; raw recent observations.
- Responsive/failure: decision queue and provider truth survive; decorative geography is removed because it does not represent endpoint locations.
- Differentiator: prioritizes security decisions and evidence weakness rather than dashboard volume.

#### `/analytics` - Signal Composition

- Mission: explain the composition of retained endpoint observations and detection signals.
- Primary question: what types of evidence dominate the current retained window?
- Current data: endpoint snapshot, applications, network observations, explicit detection events, and latest observations.
- Missing data: durable trend history and statistically valid baseline deltas.
- Signature: evidence distribution with direct investigation pivots.
- Wave: 3 refinement; preserve current operational semantics now.

### SOC

#### `/alerts` - Triage Cockpit [Wave 1]

- Mission: prioritize deduplicated detections without hiding trust or response constraints.
- Primary question: which detection should I investigate next, and can it be trusted and acted on?
- Current data: operational alerts enriched with D2 detection evidence read models and identity context.
- Missing data: assignment collaboration, SLA, and full incident membership where not represented.
- Primary actions: keyboard selection, open detail, filter, change density, and pivot to represented entities.
- Trust requirements: severity, integrity, completeness, provider truth, response readiness, age, and evidence state visible in the primary scan.
- Signature: evidence-weighted queue with a persistent triage context rail.
- Hierarchy: scan fields; rule/ATT&CK/entity/owner metadata; evidence identifiers and source references.
- Responsive/failure: critical trust columns survive; legacy, unavailable, degraded, simulated, and unbound evidence remain explicit.
- Differentiator: trust and actionability are queue dimensions, not detail-page surprises.

#### `/alerts/[fingerprint]` - Detection Investigation Instrument [Wave 1]

- Mission: explain why the detection exists, prove its evidence lineage, and establish whether a precise response is safe.
- Primary question: what happened, why did it fire, how trustworthy is the evidence, and what can I safely do?
- Current data: alert lifecycle, DetectionEvidenceV1 read model, provider snapshot, completeness, matched/risk factors, ATT&CK mappings, source events, governed artifact IDs, exact target, Agent capability/policy, command state, and receipt.
- Missing data: inferred causal edges, artifact body metadata not resolved by D3, incident collaboration, and any target identity not present in evidence.
- Primary actions: navigate evidence levels, inspect source events, pivot to rule, and request exact-instance response when all gates pass.
- Trust requirements: decision strip, dual-time provider truth, evidence spine, completeness, hash/binding, response preflight, and verified outcome.
- Signature: vertical Evidence Spine joined to a non-uniform decision surface.
- Hierarchy: decision strip; explanation/causality/completeness; raw evidence, governed artifact references, and command receipt.
- Responsive/failure: decision and readiness stay above forensic tables; legacy/unbound evidence renders read-only and cannot create authority.
- Differentiator: analytic proof, collection quality, exact-target safety, and outcome verification coexist without conflation.

#### `/incidents` and `/incidents/[incidentId]` - Investigation Room

- Mission: operate a living security case through evidence, entities, decisions, response, and closure.
- Current data: incident queue/detail, attack story, evidence, entities, actions, audit, and represented lifecycle fields.
- Missing data: collaborators, root-cause state, SLA, and closure requirements where absent from the current contract.
- Signature: investigation story plus decision trail.
- Wave: 2. Do not fabricate missing case-management fields.

#### `/soc/hunting` - Detection Lab and Hunt Workbench [Wave 1 detection engineering; Wave 2 hunting refinement]

- Mission: run bounded hunts, promote validated hypotheses, and assess versioned rule health and efficacy.
- Primary question: is this rule healthy, supported by evidence, and safe to enable?
- Current data: hunting schema, saved hunts, rules, versions, lifecycle, query/config, backtests, recent runs, efficacy runs, ATT&CK mappings, noise controls, errors, and known gaps.
- Missing data: provider dependency graph, longitudinal trend beyond retained runs, and live endpoint-to-alert latency when evidence mode is synthetic.
- Primary actions: run/save hunt, create rule, validate, backtest, test, enable/disable/deprecate, version configuration.
- Trust requirements: evidence mode, version alignment, latest validation/backtest, run error, known gaps, and explicit synthetic limitations.
- Signature: rule health matrix plus efficacy/coverage lab surrounding the selected rule.
- Hierarchy: readiness and health; rule logic, runs, coverage, efficacy; version history, configuration, examples, and errors.
- Responsive/failure: rule selection and readiness precede configuration; no-data and synthetic evidence remain explicit.
- Differentiator: lifecycle gates, measured efficacy, noise pressure, and limitations are visible in one lab.

#### `/soc/entity-graph` - Relationship Investigation

- Mission: inspect evidence-scoped entity relationships and attack paths.
- Current data: represented entity graph, criticality, relationships, and evidence-backed paths.
- Missing data: any edge not returned by the graph service.
- Signature: focus entity, bounded expansion, evidence-backed edges, and detail rail.
- Wave: 2.

#### `/soc/exposure` - Exposure to Remediation Planner

- Mission: explain applicable exposure and prioritize supported remediation.
- Current data: exposure graph and remediation priority workspace.
- Missing data: campaign state not represented by remediation services.
- Signature: explainable priority field using applicability, evidence, likelihood, criticality, reachability, controls, and patch availability when present.
- Wave: 2.

#### `/soc` - SOC Operations

- Mission: cross-SOC operating overview from the existing SOC service.
- Architecture: retain as a compact SOC index; it must not compete with Command or duplicate the alerts queue.
- Wave: 2 route rationalization.

### Assets

#### `/devices` and `/devices/[deviceId]` - Device Estate and Anatomy

- Mission: locate device posture and inspect one endpoint's identity, telemetry, policy, activity, and response boundary.
- Current data: device inventory/detail, module extensions, shell/module capability, and attributed user context.
- Missing data: live process relationships beyond represented telemetry.
- Signature: estate matrix for list; endpoint anatomy for detail.
- Wave: 3, with context continuity from alerts and endpoint control.

#### `/users` and `/users/[userId]` - Identity Risk Workspace

- Mission: understand endpoint-attributed identity behavior, scope, risk, privacy, and governed actions.
- Current data: directory/user management data and endpoint-attributed activity.
- Missing data: claims not represented by the identity/endpoint contracts.
- Signature: behavior change chronology plus transparent risk drivers and privacy boundaries.
- Wave: 3.

#### `/applications` and `/applications/[entityId]` - Application Activity

- Mission: explain observed application lifecycle and endpoint context.
- Current data: application observations built from endpoint snapshots.
- Missing data: software reputation or provenance not supplied by the backend.
- Signature: application lifecycle lane linked to represented users/devices/events.
- Wave: 3.

#### `/network`, `/network/assets`, `/network/connections`, `/network/domains`, `/network/events`, `/network/sensors`

- Mission: attribute network behavior to processes, endpoints, sensors, and retained events.
- Current data: live network workspace, alerts, sensors, asset/connection/domain/event views.
- Missing data: packet/content visibility and inferred relationships not represented by the service.
- Signature: process-to-destination relationship explorer with sensor truth.
- Wave: 3.

#### `/network/investigations` and `/network/investigations/[investigationId]`

- Current behavior: investigation list plus detail redirect into the authoritative alert route.
- Architecture: preserve alert authority; rationalize naming in Wave 3 without duplicating evidence state.

### Operations

#### `/endpoint-control` - Endpoint Operational Twin [Wave 1]

- Mission: understand what one managed endpoint is doing now and what can safely be changed.
- Primary question: what is this endpoint's current operational state, and which actions are genuinely available?
- Current data: Agent state, user/device attribution, endpoint activity, telemetry counters, capability/policy state, and command controls.
- Missing data: full process tree, arbitrary shell, content capture, and historical exact-target identity unless supplied by evidence.
- Primary actions: select endpoint, inspect domain tabs, search fleet, and use governed controls supported by capability and authorization.
- Trust requirements: current observation time, provider/Agent state, capability, policy, authority, and explicit unavailable reasons.
- Signature: selected endpoint digital twin with fleet rail, operational canvas, and response readiness rail.
- Hierarchy: identity/current state/readiness; activity domains and risk; raw observations and command lifecycle.
- Responsive/failure: selected endpoint truth and readiness remain; fleet and context rails become drawers/stacks; offline endpoints cannot masquerade as actionable.
- Differentiator: response controls are part of an explicit, inspectable readiness model.

#### `/support` - Operational Support Workspace

- Mission: resolve employee issues with represented user, device, Agent, alert, session, consent, receipt, and timeline context.
- Current data: support queue/detail, most recent IAM-linked ticket, user context, and represented remote-support lifecycle.
- Missing data: integrations or consent states not in current contracts.
- Signature: ticket-to-endpoint resolution timeline.
- Wave: 3.

#### `/policies` and `/policies/[policyId]` - Policy Control

- Mission: understand effective controls, conflicts, rollout state, and governed policy edits.
- Current data: live policies, endpoint privilege workspace, policy detail, and Agent policy editor.
- Missing data: impact simulation where not returned by services.
- Signature: human-readable rule, scope, rollout, and observed outcome sequence.
- Wave: 3.

#### `/updates` - Endpoint Remediation

- Mission: stage trusted remediation and prove provider execution and endpoint verification.
- Current data: remediation provider/catalog/rings/workflow represented by existing services.
- Missing data: campaign metrics beyond current contracts.
- Signature: staged rollout and verification lane.
- Wave: 3.

### Administration

#### `/agents` and `/agents/[agentId]` - Fleet Operations

- Mission: manage enrollment, health, capability, policy, update, and command delivery across Agents.
- Current data: Agent detail, operational snapshot, command signing posture, support association, and permission gates.
- Missing data: topology edges or rollout clusters not represented by current services.
- Signature: fleet health/capability matrix and rollout field.
- Wave: 2.

#### `/platform-health` - System Health Cockpit

- Mission: expose SLO, scheduler, update-ring, scale, and recovery evidence.
- Current data: platform health service response and permission state.
- Missing data: dependency/blast-radius edges absent from that response.
- Signature: real service/data-flow topology where relationships exist; otherwise a dependency-ordered health ledger.
- Wave: 3.

#### `/enterprise-platform` - Enterprise Trust Posture

- Mission: inspect SSO, SCIM, RLS, HA, recovery, command signing, and identity-link posture.
- Current data: enterprise platform status and identity links.
- Missing data: external system facts not returned by platform services.
- Signature: enterprise trust chain and fail-closed boundaries.
- Wave: 3.

#### `/integrations` - Data Fabric

- Mission: show source, ingest, normalization, quality, storage, detection, and destination state.
- Current data: integration workspace and current manage permissions.
- Missing data: pipeline edges, volume, lag, loss, or schema facts absent from the data-fabric service.
- Signature: truthful pipeline topology with no fake animated flow.
- Wave: 3.

#### `/audit` - Evidence Ledger

- Mission: prove actor, action, target, scope, time, authority, correlation, outcome, and available before/after state.
- Current data: live audit entries.
- Missing data: cryptographic immutability proof unless represented by the contract.
- Signature: immutable chronology and correlation ledger.
- Wave: 3.

#### `/team` - Operational Ownership

- Mission: expose current team, site, device, and activity ownership context.
- Current data: user management directory and observed time.
- Missing data: schedules/on-call state not represented by the service.
- Signature: responsibility map grounded in real ownership only.
- Wave: 3.

#### `/settings` - Runtime Boundaries and Preferences

- Mission: manage represented interface preferences and explain runtime boundaries.
- Current data: focused settings panel and user permission state.
- Missing data: deployment configuration not exposed by the runtime.
- Signature: explicit local preference versus deployment-managed boundary.
- Wave: 3.

#### `/profile` - Personal Security Context

- Mission: show signed-in identity, account scope, and employee-facing security context.
- Wave: 3.

## Shell, Navigation, and Interaction Contract

- The sidebar and command palette continue to derive from the canonical workspace registry and role permissions.
- The top bar retains environment selection, provider exception state, notifications, and user identity.
- The context bar owns route identity, entity breadcrumbs, display density, and investigation-context affordances.
- `Ctrl+K` remains the global command entry. Queue and list workspaces add documented-in-control arrow-key movement without capturing keys inside form fields.
- Focus is restored after drawers/dialogs close. All icon-only commands have accessible names and tooltips where their meaning is not universal.
- Motion uses the existing reduced-motion contract. Critical state does not rely on animation.

## Wave 1 Implementation Map

1. Login: align the trust chain to Identity -> Session -> Policy -> Audit and subordinate configuration diagnostics.
2. Shell/context: add shared truth vocabulary, density semantics, and route-aware investigation context/rail behavior.
3. Command: replace generic metric composition with Operational Pulse and decision lanes using existing live data only.
4. Alerts queue: expose integrity, completeness, provider truth, readiness, and age in the scan; add dense mode and keyboard navigation.
5. Alert detail: introduce Decision Strip, Evidence Spine, dual-time truth, provenance, forensic depth, and response preflight without changing D3 semantics.
6. Endpoint response: express current Agent actionability as a response-readiness matrix and retain exact-instance restrictions.
7. Detection Engineering: make selected-rule health, lifecycle gates, coverage, efficacy, and evidence limitations visible as one Detection Lab.

## Wave 2 Implementation Map

1. Incidents: retain the versioned case system, evidence set, attack story, collaboration, and response lifecycle; add an Incident Command Strip, a chronological cross-source Storyline, and closure-readiness truth. Story order is recorded chronology and never fabricated causality.
2. Hunting: separate `/soc/hunting` from Detection Engineering into a Hunt Workbench while retaining the bounded read-only structured query service, declared coverage, raw rows, saved hunts, and gated detection promotion. Result Story summarizes only returned timestamps, row shape, coverage, and explicit entity references.
3. Entity Graph: retain the existing bounded graph builder and graph engine; add graph-level truth, selected-edge provenance, supporting event references, entity/source pivots, and keyboard-operable relationship inspection. No edge is created in the frontend.
4. Agents: retain provider-calculated fleet health, sensor truth, policy, telemetry, commands, releases, and Agent detail. Add a Fleet Field, deterministic repeated-failure clusters, capability-gap visibility, keyboard row movement, and separate Agent-trust versus endpoint-operations pivots.
5. Exposure: retain the current contextual priority calculation, applicability gate, KEV/EPSS truth, patch trust, objectives, campaigns, and fresh-evidence verification. Add an Explainable Priority Field that names unavailable dimensions and exposes factor reasons and uncertainty without inventing a score.

Wave 2 backend gaps remain explicit: Incident relationships not represented by the case/incident contracts are absent; Hunt autocomplete and interpretation are absent; graph edges are limited to stored telemetry, inventory, and exposure evidence; fleet deployment failures are not inferred beyond deterministic represented fields; and exposure dimensions remain unavailable when their provider or explicit classification is unavailable.

## Deferred Work

Wave 3 remains intentionally deferred: assets, platform health, audit, data fabric/integrations, support, and administration refinement. The route architecture above constrains Wave 3 without representing it as complete.

## Verification Contract

Wave 1 and Wave 2 must retain D1/D2/D3 unit coverage. Wave 2 adds assertions for Incident storyline and closure truth, Hunt context/raw evidence, edge provenance and bounded graph behavior, fleet state/capability/failure clusters, explainable exposure priority, shared context continuity, keyboard behavior, responsive critical-state retention, reduced motion, and canonical failure states. Existing R8 and R13 audits remain release gates. Browser QA is reported separately for source review, browser render, authenticated data, responsive, keyboard, and reduced motion; authentication is never bypassed to manufacture coverage.

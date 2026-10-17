# A2D4 P1 Product Readiness Matrix

Date: 2026-10-17  
Baseline: `snapshot-a2d4-p0-2026-10-16`  
Dashboard start: `5db6291cb6b98a44c9040e621c643cb781bd67cb`  
Agent start: `d910af2494f95ae70186ee3926bdf9c73a32ed53`

## Evidence Rules

- `PASS` means the authenticated route rendered its primary workspace, exposed a real read or governed action, and showed no document-level horizontal overflow or runtime error in the recorded review.
- `PASS_WITH_LIMITATION` means the page is operational but accurately exposes a provider, role, or evidence limitation.
- Employee routes inherit the accepted A2D3.2 scoped-employee browser matrix because P1 does not modify the employee surface. The P1 administrator session still verifies the negative permission boundary.
- Empty, loading, error, and permission states are source- and test-backed unless a row explicitly names live browser evidence.

## Canonical Route Inventory

| Route | Class | Persona | Primary goal / action | Required backend truth | State and permission evidence | Responsive risk | Result / exact limitation |
|---|---|---|---|---|---|---|---|
| `/` | Core operational | Admin, SOC, IT | Identify urgent work and pivot to the owning queue | Scoped dashboard summaries | Authenticated 1440 browser render; role-gated by `dashboard.view` | Dense decision bands | PASS |
| `/analytics` | Investigation | Admin, SOC | Review evidence trends and distributions | Scoped analytics aggregates | Authenticated 1440 render; `analytics.view` | Chart/table compression | PASS |
| `/incidents` | Core operational | SOC | Triage, investigate, own, respond, verify, resolve | Incident, evidence, entity, receipt, and ownership records | Authenticated 1440/1920 render; explicit loading/error/empty states; `incidents.view` | Three-pane workbench | PASS |
| `/alerts` | Core operational | SOC | Triage deduplicated detections and pivot to evidence | DetectionEvidenceV1 plus alert lifecycle | Authenticated 1440 render; `incidents.view` | Dense queue/detail | PASS |
| `/soc/detections` | Investigation | Detection engineer, SOC | Review rule readiness, test evidence, and deployment state | Detection definitions, efficacy and deployment health | Authenticated 1440 render; `detections.view` | Wide evidence workspace | PASS |
| `/soc/hunting` | Investigation | Hunter, SOC | Build and run bounded hunts; promote validated results | Hunt schema, query results, saved hunts | Authenticated 1440 render; `hunting.view` | Results must dominate after execution | PASS; unsupported exact provenance is not advertised as a query authority |
| `/soc/exposure` | Investigation | SOC, vulnerability operator | Prioritize exposure and remediation ownership | Provider-backed software/exposure assessment | Authenticated 1440 render; `soc.view` | Table/detail balance | PASS_WITH_LIMITATION; provider-backed exposure, not an independent vulnerability scanner |
| `/soc/entity-graph` | Investigation | SOC | Explore a bounded evidence neighborhood | Scoped entity and relationship records | Authenticated 1440 render; bounded node model; `soc.view` | Canvas containment | PASS |
| `/devices` | Core operational | IT, SOC | Find managed endpoint posture and pivot to control | Device/Agent inventory and posture | Authenticated 1440 render; `devices.view` or `agents.view` | Inventory table | PASS |
| `/users` | Investigation | SOC, IT | Review operational identity and endpoint-attributed activity | Operational user/session and linked evidence | Authenticated 1440 render; `users.view` | Bounded User 360 sections | PASS_WITH_LIMITATION; file-event user causality remains unresolved |
| `/applications` | Investigation | IT, SOC | Review observed application lifecycle | Agent application observations | Authenticated 1440 render; `applications.view` | Inventory/detail | PASS |
| `/network` | Investigation | SOC | Review process-to-destination network evidence | Agent/network provider evidence | Authenticated 1440 render; `network.view` | Dense relationship table | PASS |
| `/support` | Support | IT, support, security | Work request queue, conversation, context, consent, and next action | Support tickets/messages, delivery receipts, attended-session state | Authenticated 1440/1920 render; `support.view`; governed action states | Three-pane case layout | PASS |
| `/endpoint-control` | Control | IT, endpoint security | Inspect endpoint digital twin and issue governed responses | Live Agent heartbeat, policy, capabilities, telemetry and receipts | Authenticated 1440/1920/1024 render against FOX; `agents.view` | Tabs and control rail | PASS_WITH_LIMITATION; action availability remains Agent-policy and provider gated |
| `/policies` | Control | Security admin, endpoint operator | Govern Agent rollout and File Policy V1 | PostgreSQL policy state, live Agent readiness, matches and command receipts | Authenticated dark/light 1920, 1440, 1024 and 390 review; `policies.view`; save requires `policies.manage` | New three-column workspace collapses to one column | PASS_WITH_LIMITATION; ordinary file events do not emit SHA-256 and removable enforcement was not destructively exercised without media |
| `/updates` | Control | IT | Stage trusted endpoint remediation and verify outcome | Catalog, rings, provider execution and receipts | Authenticated 1440 render; `remediation.view` | Table/detail/rail | PASS |
| `/agents` | Admin | IT, platform admin | Review enrollment, health and command delivery | Agent control-plane repository | Authenticated 1440 render; `agents.view` | Fleet table | PASS |
| `/agents/:id` | Admin / control | IT, platform admin | Inspect Agent runtime separately from endpoint behavior | Heartbeat 1.3, queue, policy, sensors, provider health and command receipts | FOX authenticated 1440 and 1024 render | Dense digital twin | PASS |
| `/team` | Admin | Operations lead | Review dense roster, ownership and selected person context | Operational team records | Authenticated 1440 render; `team.view` | Roster/detail | PASS; operational identity remains separate from IAM authority |
| `/admin/identity-access` | Admin | Security admin | Read authoritative principals, roles, scopes, sessions and history | IAM-B/C read model | Authenticated 1440 render; `access.view` | Dense administration tables | PASS_WITH_LIMITATION; IAM-C.1 write administration remains intentionally deferred |
| `/audit` | Admin | Auditor, security admin | Review command, policy and security accountability | Immutable scoped audit records | Authenticated 1440 render; `audit.view` | Large audit table | PASS |
| `/enterprise-platform` | Admin | Platform admin | Review SSO, SCIM, RLS, HA and recovery posture | Platform configuration/readiness evidence | Authenticated 1440 render; platform-health permission | Configuration/readiness page | PASS_WITH_LIMITATION; status is readiness evidence, not deployment certification |
| `/integrations` | Admin / configuration | Platform admin | Govern connectors, normalization and delivery state | Integration repository and provider receipts | Authenticated 1440 render; `integrations.view` | Table/forms | PASS |
| `/platform-health` | Admin | Platform/SRE | Review SLO, scheduler, update and recovery evidence | Health and recovery providers | Authenticated 1440 render; `soc.view` | Metric density | PASS |
| `/settings` | Configuration | Authorized user | Set local theme/density and read runtime boundaries | Local browser preference plus server read model | Authenticated dark/light 1920 review; `settings.view` | Form bands | PASS |
| `/employee` | Employee | Employee | Understand device attention, protection and next action | Employee-scoped device/support projection | Accepted A2D3.2 employee session; admin session denied by `employee.portal` boundary | Mobile-first | PASS (inherited unchanged P0 evidence) |
| `/my-device` | Employee | Employee | Understand relevant device health and get help | Employee-scoped device projection | Accepted A2D3.2 scoped session | Mobile-first | PASS (inherited unchanged P0 evidence) |
| `/my-notifications` | Employee | Employee | Review support, consent and device updates | Employee notification receipts | Accepted A2D3.2 scoped session | Mobile list | PASS (inherited unchanged P0 evidence) |
| `/my-support` | Employee / support | Employee | Review cases, converse and manage explicit consent | Employee-scoped support records and receipts | Accepted A2D3.2 scoped session | Conversation layout | PASS (inherited unchanged P0 evidence) |
| `/privacy-access` | Employee | Employee | Understand collection boundaries and attended access | Privacy and remote-session truth | Accepted A2D3.2 scoped session | Reading layout | PASS (inherited unchanged P0 evidence) |
| `/my-settings` | Employee / configuration | Employee | Set local portal preferences | Local browser preference | Accepted A2D3.2 scoped session | Form layout | PASS (inherited unchanged P0 evidence) |
| `/login` | Authentication | All | Authenticate with assigned provider or local-development break glass | Existing auth provider and session contracts | Visual/error-state review only; auth semantics unchanged | Narrow form | PASS_WITH_LIMITATION; local break glass remains development-only and audited |

## File Policy Condition Readiness

| Condition | Classification | Provider / precision | Enforceable use | Verification / rollback |
|---|---|---|---|---|
| SHA-256 | SUPPORTED_AUTHORITATIVE | Bounded filesystem/removable content hash; exact when emitted | Audit, queue alert, governed hash block | Exact hash plus terminal Agent receipt; unblock exact hash |
| File identity | SUPPORTED_AUTHORITATIVE | Volume/native file identity hash | Audit and queue alert | Match bound to source event; no endpoint mutation |
| Path hash | SUPPORTED_OBSERVED | Exact authorized privacy-safe path hash | Audit and queue alert | Observed path hash; no endpoint mutation |
| MOTW ZoneId | SUPPORTED_AUTHORITATIVE | Windows `Zone.Identifier` metadata | Audit, queue alert, or hash block only when SHA-256 is also present | ZoneId evidence plus receipt; unblock hash when used |
| Extension | SUPPORTED_OBSERVED | Case-insensitive observed extension | Audit and queue alert | Source event; no endpoint mutation |
| Removable destination | SUPPORTED_CORRELATED | Activity within current authoritative removable mount | Audit, queue alert, governed read-only | Correlation reasons plus receipt; restore write access |
| USB device identity | SUPPORTED_CORRELATED | Exact hashed device or serial on correlated event | Audit, queue alert, governed read-only | Device identity plus receipt; restore write access |
| Endpoint | SUPPORTED_AUTHORITATIVE | Authenticated Agent/device scope | Scopes another supported condition/action | Authenticated identity; remove endpoint from scope |
| File open | UNSUPPORTED | P0 provider does not observe opens | None | Rejected when enabling |
| Download URL | UNSUPPORTED | MOTW does not prove URL/browser causality | None | Rejected when enabling |
| Exact copy | UNSUPPORTED | Destination observation is not exact source-to-destination proof | None | Rejected when enabling |
| User-file causality | UNSUPPORTED | Session attribution unresolved | None | Rejected when enabling |
| Process-file causality | UNSUPPORTED | Process attribution unresolved | None | Rejected when enabling |

## Real Control Audit

| Control family | Classification | Authority and terminal evidence |
|---|---|---|
| Sidebar, command palette, cross-page pivots | NAVIGATION | Canonical registry plus permission filtering; all operator routes reached in authenticated 1440 review |
| Queue filters, tabs, graph expansion, hunt inputs | FILTER / LOCAL_UI_STATE | Change visible workspace state without implying provider mutation |
| Readiness, health, evidence and audit facts | READ_ONLY | Provider-backed or explicitly unavailable/degraded |
| Support, incident, integration, remediation and endpoint commands | REAL_ACTION | Existing permission, policy, reason, provider, loading, receipt and verification contracts preserved |
| File Policy create/update | REAL_ACTION | `policies.manage`, reason, optimistic revision, live-provider validation and scoped RLS persistence |
| File Policy preview | REAL_ACTION without endpoint mutation | Historical scoped evaluation states that a preview does not prove a block would have occurred |
| File Policy audit/queue alert | REAL_ACTION | Idempotent match receipt persisted against policy revision and source event |
| File Policy hash block/read-only | REAL_ACTION when ready | Exact evidence, Agent capability and Agent policy required; terminal command receipt; explicit inverse rollback |
| File Policy quarantine/storage denial | UNAVAILABLE | Visible limitation; no executable control because required authority is absent |
| IAM-C.1 mutations | UNAVAILABLE | Deferred and explained; no fake edit authority |

No unexplained production-facing `PLACEHOLDER` control was found in the reviewed canonical routes. Secondary empty space in the Endpoint Privilege Management view remains P2 cosmetic because it neither creates false authority nor blocks an operation.

## Browser Evidence Summary

- All 24 canonical operator routes rendered in one authenticated 1440 pass with expected primary heading, no runtime-error text, no stuck loading after provider completion, and zero document-level horizontal overflow.
- Core 1920 checks: Incidents, Support, Endpoint Control, Policies and Settings.
- Constrained checks: Endpoint Control and Policies at 1024; Policies at 390. The unchanged remaining surfaces retain accepted A2D3.2 responsive evidence.
- File Policy V1 was visually reviewed in dark and light themes. Light theme computed `rgb(244, 246, 249)` body background and `rgb(23, 32, 51)` body text; dark theme was restored after review.
- The live FOX preview policy produced three persisted matches from the disposable qualification extension: one `file_created` and two `file_modified`, each labeled `OBSERVED`, with no endpoint mutation.
- An enabled `FILE_OPEN` policy was rejected with the exact unsupported-provider reason.
- No removable media was present. Removable enforcement readiness was reviewed without destructive USB testing.


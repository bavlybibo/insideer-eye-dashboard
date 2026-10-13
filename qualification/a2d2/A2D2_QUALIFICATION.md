# A2D2 bidirectional Agent and Dashboard qualification

Qualification date: 2026-10-02

## State

**PARTIAL**

The planned A2D2 P0/P1 Dashboard closure is complete. Every audited implemented
Agent/control-plane feature now has a deliberate API/model/UI representation,
and every audited Dashboard claim has an identified authority or an explicit
unsupported/partial label. Source, unit, PostgreSQL integration, quality,
production build, Docker build, and authenticated browser acceptance gates pass.

The overall feature set remains PARTIAL because no disposable enrolled H13
endpoint or attended remote-support provider was available. Seventy-nine
implemented/exposed rows therefore remain `LIVE_UNVERIFIED`. Six requested
capabilities are truthfully `NOT_SUPPORTED` and require a later Agent, server,
or privacy architecture milestone. Synthetic QA evidence was not treated as live
Agent proof.

## Authority

- Agent candidate: RC19 7R8 H6, version `0.20.0-beta.3`.
- Candidate core SHA-256:
  `7ceab24b6a3d490e5e8d502a4339b66d8ab51286a04ec14dfc2ec714ab2f3221`.
- Exact H13 package SHA-256:
  `34bb06d561d7ef5482542748fbf7b1524ea7da53918d969a1522a163c01846af`.
- Contract Authority 1.4 bundle SHA-256:
  `5283a1c00f40d549602d1de391e71cff1312b3091373f1717e660c9fe1e40f8c`.
- Dashboard baseline: `0.63.3-r13.5-product-language-states`.
- Exact runtime: Node `22.16.0`, npm `10.9.2`.
- Matrix SHA-256:
  `7700b798e1604d9e3735bf5f938aec2293f9d446037f82ac84dd1000fd9493d9`.

## Master Matrix

Machine-readable authority:
`contracts/agent-dashboard-feature-parity-v1.json`.

| State | Count |
| --- | ---: |
| Total features | 85 |
| FULLY_EXPOSED | 57 |
| READ_ONLY | 18 |
| PARTIAL_BY_DESIGN | 4 |
| NOT_SUPPORTED | 6 |
| PARTIAL_UI | 0 |
| BACKEND_ONLY | 0 |
| AGENT_ONLY | 0 |
| DASHBOARD_ONLY | 0 |
| LIVE_UNVERIFIED | 79 |

Implementation, exposure, and live proof remain independent fields. A
`FULLY_EXPOSED` row is not claimed as live-proven.

## Sensors

All ten canonical sensor families are represented at fleet and Agent-detail
level:

| Sensor | Agent observation and boundary | Dashboard location |
| --- | --- | --- |
| health | Heartbeat, runtime and provider health; not user presence | Agent Overview/Sensors, Fleet |
| process_activity | Process lifecycle and bounded reconciliation | Agent Activity, Endpoint Control |
| registry_activity | Monitored persistence-sensitive changes only | Endpoint Control Registry, Agent Sensors |
| data_movement | Typed file activity; no exact copy lineage | Agent Activity, Endpoint Control Files |
| network_attribution | Connection/listener metadata with process attribution when supplied; no packets | Agent Activity, Endpoint Control Network |
| usb_port_monitoring | Connect/remove/device state with privacy-preserving identity | Agent Activity, Endpoint Control USB |
| foreground_activity | Foreground process samples; no title, URL, document or typed text | Agent Activity, Endpoint Control User context |
| clipboard_activity | Format/change/process/session metadata only; no content | Agent Activity, Endpoint Control User context |
| removable_transfer_correlation | Temporal/typed correlation only; no causal copy claim | Agent Activity, Endpoint Control USB/transfers |
| safe_commands | Advertised typed control-plane readiness | Agent Sensors/Commands, Endpoint Control |

Fleet degradation now includes all ten sensor families. APIs and UI preserve
unavailable, stale, not-collected, degraded, and unsupported distinctions.

## Processes

- **Current:** supported as paged, bounded reconciliation for the selected
  endpoint. It is not represented as a perfect instantaneous OS inventory.
- **History:** separately available as paged process lifecycle events.
- **Identity:** PID plus Agent-observed process start identity is retained for
  response. Parent identity, executable identity, hash/signature, session/user,
  source and freshness are shown only when supplied.
- **Response:** terminate-process and terminate-process-tree are enabled only
  for an exact instance. Incomplete identity remains read-only/blocked; PID-only
  termination was not reintroduced.
- **Pivots:** selected process detail provides available network, file/data,
  detection/evidence and governed command context.

## User Session

Authoritative presence is **NOT SUPPORTED**. Heartbeat, process session IDs and
foreground attribution are not used to invent online-user, active-user, locked
or logged-out state.

The missing capability is a typed Windows session-presence provider and
canonical contract for logon/logoff, lock/unlock, console/RDP,
active/inactive, and connect/disconnect transitions.

## Foreground And Applications

The foreground surface exposes process/application identity, PID,
user/session association where present, focus timing, source and freshness.
Application usage is **PARTIAL_BY_DESIGN**: foreground transitions and process
events provide a bounded observed timeline, not complete application history.
Window titles, browser URLs, document names and typed text are not claimed.

## Files

The Agent supplies typed file activity and available timestamp, process,
user/session, volume, hash, classification and removable context. Field
availability is rendered explicitly. The current contract does not carry an
authoritative paired `source -> operation -> destination` lineage.

File movement near removable activity is labeled correlated/observed evidence,
not exact copy proof. Detection/evidence and process pivots remain available
without exposing unsupported raw content.

## Copy/Paste

**NOT SUPPORTED as human or exact file causality.**

Clipboard telemetry is metadata-only. It may report a change, format and
process/session attribution, but not clipboard content, a human actor, copied
object, or destination. File reads, later creates, clipboard changes and USB
activity may be correlated; none is labeled exact Copy/Paste.

## USB And Removable

Connect, remove, device state, storage restriction, read-only state and
removable-transfer correlation are exposed. Raw serial identifiers are not
displayed. The six source-backed controls are placed in the USB workflow:
`restrict_usb_storage`, `restore_usb_storage`,
`set_removable_read_only`, `restore_removable_write_access`,
`disable_usb_device`, and `enable_usb_device`.

## Network

The Dashboard exposes local/remote endpoints, protocol, direction, listener
state, timestamp, process identity and user/session attribution when supplied.
It does not claim packet payloads, full traffic capture or complete browsing
history. Network and per-program isolation actions are typed and policy-gated.

## Registry

The P0 registry gap is closed. Endpoint Control has a dedicated Registry tab
that renders monitored persistence-sensitive key events, process/PID/session,
mutation, persistence classification, hashed key identity, provenance,
freshness and privacy boundary. Registry observations can pivot into endpoint
and investigation context; arbitrary registry values are not exposed.

## Agent Health

Agent and fleet surfaces expose immutable identity, hostname/device, Agent
version, last heartbeat, freshness-derived online/offline/stale state, sensor
health, policy state, queue/transport state, capabilities, command activity,
integrity/tamper posture, reconnect and release context where reported.
`ONLINE`, `OFFLINE`, `STALE`, and `DEGRADED` remain distinct.

## Agent Metadata

Rename, alias, tags, notes, business owner and criticality are **NOT
SUPPORTED**. Immutable Agent/device/credential identity and enrollment-owned
fields remain read-only. A later milestone must define a separate server-owned
metadata aggregate, API, permission model and audit history rather than mutate
canonical machine identity.

## Commands

All 23 exact source commands are exposed in domain-appropriate workflows:

| Domain | Commands |
| --- | --- |
| Agent/investigation | `collect_snapshot`, `refresh_policy`, `flush_event_queue`, `restart_agent`, `run_connection_test`, `collect_forensic_package` |
| Process | `terminate_process`, `terminate_process_tree` |
| Session | `lock_workstation` |
| USB | `restrict_usb_storage`, `restore_usb_storage`, `set_removable_read_only`, `restore_removable_write_access`, `disable_usb_device`, `enable_usb_device` |
| Network | `isolate_network`, `release_network`, `isolate_program_network`, `release_program_network` |
| File | `quarantine_file`, `restore_quarantined_file`, `block_file_hash`, `unblock_file_hash` |

Every command retains capability, policy, IAM permission, approval, freshness,
reason and exact-target gates as applicable. Endpoint Control now renders the
immutable lifecycle, execution receipt, exact-target verification, evidence
hash, audit reference and rollback truth. HTTP acceptance is not rendered as
green success. All command rows remain `LIVE_UNVERIFIED`.

## Agent Restart

`restart_agent` has a governed create/delivery/receipt/terminal-result flow.
The Dashboard now derives return proof only from a heartbeat later than the
command and a higher restart counter. Acceptance or a scheduled receipt alone
is not restart success. Source/API/UI lifecycle closure is complete; actual
restart and reconnect against an enrolled H13 endpoint remain live-unverified.

Safe stop/start is not implemented and was not invented. Restart, credential
revocation, decommission and uninstall retain their distinct semantics.

## Remote Support

The source/API/UI chain covers request, employee consent, provider capability,
view-only, control consent, JIT elevation, typed actions, pause, resume,
termination, expiry, revocation and provider receipts. Agent enrollment does
not imply provider media authority. No attended provider session was available,
so all five provider-capability rows remain `LIVE_UNVERIFIED`.

## Policy

Policy version, digest/authority receipt, current-versus-desired state, sensor
modes, privacy controls, response gates, rollout/acknowledgement and failure
state are exposed where supplied. Existing policy, RBAC, IAM, approval and
exact-instance semantics were preserved.

## Updates And Releases

Current version, desired version, ring, rollout, health, failure and rollback
state are read-only where reported by the existing release/update authority.
No update is called successful without post-update Agent truth.

## User 360

User 360 preserves operational endpoint identity separately from authoritative
IAM identity. It exposes supported devices, sampled foreground/application
context, processes, file/data movement, USB, network, detections, incidents,
support and risk pivots. It explicitly does not infer current presence/session
state.

## Agent Detail

Agent Detail remains the digital twin for one endpoint and provides deliberate
tabs or deep links for Overview, Sensors, Processes, Activity, Files, USB,
Network, Registry, Policy, Commands, Response, Support, Integrity,
queue/transport, version/release and audit/history. Deep links now select the
requested Commands and Activity tabs correctly.

## Fleet

Fleet supports search and inspection by status, version, policy, health, last
seen, ownership, all ten sensor families, update/release, command activity and
support state. Alias/tags are not shown as editable because no authority exists.
Broad high-impact bulk response remains unsupported; commands are individually
governed.

## Backend-Only Gaps

**0 after P0/P1 closure.**

The previously hidden registry observation surface and four omitted fleet
sensor families are now represented. No additional backend-only feature was
found in the audited 40-capability, 23-command, 10-sensor and five-provider
sweep.

## UI-Only Gaps

**0 unsupported authoritative claims or controls.**

Session presence, exact file lineage, human Copy/Paste, editable Agent metadata,
service stop/start and broad bulk response are explicitly unavailable,
partial-by-design or absent rather than rendered as working controls.

## P0/P1 Fixes Completed

- Added the Endpoint Control Registry model, query acceptance, tab and operator
  panel.
- Expanded fleet and Agent-detail health projection to all ten sensors.
- Corrected Activity classification for registry, foreground, clipboard and
  removable events.
- Added Agent-detail deep-link tab selection.
- Added immutable command lifecycle, receipt, verification, audit/hash and
  rollback presentation.
- Added restart reconnect proof derived from later heartbeat and restart
  counter.
- Added unmistakably synthetic QA fixtures for all ten sensors, registry rows
  and a command receipt.
- Split command and feedback modules to retain architecture budgets; final
  audit reports zero oversized components, zero TypeScript modules above the
  380-line budget and zero unreferenced modules.

## P2 Agent Or Server Features Required

1. Typed Windows session-presence provider and transition contract.
2. Privacy-approved exact file source/operation/destination lineage.
3. Separate server-owned Agent management metadata model.
4. Safe service stop/start semantics, if the product decides reachability loss
   is governable.
5. Explicit governed bulk-command authority, if broad fleet response is
   approved.

Human Copy/Paste content/causality remains a privacy architecture question, not
an implied extension of metadata-only clipboard telemetry.

## Privacy And Intentional Limits

The UI does not claim or expose raw command lines, keystrokes, clipboard
content, window/document titles, browser URLs, screen content outside attended
remote support, packet payloads, raw USB serials, arbitrary registry values,
raw file content or complete browsing history. Foreground sampling is not full
usage history, and removable correlation is not exact transfer causality.

## Live E2E Gaps

- No disposable enrolled H13 endpoint was available.
- No real telemetry stream was generated for the 79 implemented/exposed rows.
- No safe command was executed against H13.
- Restart/reconnect proof was validated at source/model/UI level only.
- No attended remote-support provider session was available.
- Browser fixtures were explicitly synthetic development/QA records.

These are retained as `LIVE_UNVERIFIED`; no endpoint result was fabricated.

## Authenticated Browser Acceptance

The authenticated development runtime at `http://127.0.0.1:3112` was used to
review the Agent fleet, Agent Detail and Endpoint Control workflows. The review
confirmed all-ten-sensor projection, registry rendering, tab deep links,
foreground/clipboard/removable activity classification, and the full persisted
command receipt/verification presentation. No console errors or warnings were
observed in the accepted views.

## Files Changed

- `qualification/a2d2/A2D2_GAP_ANALYSIS.md`
- `qualification/a2d2/A2D2_QUALIFICATION.md`
- `contracts/agent-dashboard-feature-parity-v1.json`
- `tools/a2d2-feature-parity-matrix.mjs`
- `tests/unit/a2d2-parity.test.mjs`
- `package.json`
- `src/features/agents/components/agent-fleet-capabilities.ts`
- `src/features/agents/components/agent-detail-shared.tsx`
- `src/features/agents/components/agent-detail-activity-policy.tsx`
- `src/features/agents/components/agent-detail-workspace.tsx`
- `src/features/agents/components/agent-detail-overview-sensors.tsx`
- `src/app/(platform)/agents/[agentId]/page.tsx`
- `src/app/(platform)/endpoint-control/page.tsx`
- `src/components/operational/endpoint-control-workspace.tsx`
- `src/components/operational/endpoint-control-observation-query.tsx`
- `src/components/operational/endpoint-control-model.ts`
- `src/components/operational/endpoint-control-details.tsx`
- `src/components/operational/endpoint-control-registry-panel.tsx`
- `src/components/operational/endpoint-action-rail.tsx`
- `src/components/operational/endpoint-action-definitions.ts`
- `src/components/operational/endpoint-command-feedback.tsx`
- `src/types/agent-control-plane/commands.ts`
- `src/services/agent-control-plane/command.service.ts`
- `src/services/agent-control-plane/command-create.service.ts`
- `src/services/agent-control-plane/command-detail.service.ts`
- `src/services/agent-control-plane/command-event.ts`
- `src/services/agent-control-plane/command-restart-verification.ts`
- `tools/visual-qa/fixtures.mjs`
- `tools/product-closure-audit.mjs`
- `tests/unit/phase8-d1-exact-process-instance.test.mjs`

## Gates

| Gate | Result |
| --- | --- |
| Runtime | PASS: Node 22.16.0 / npm 10.9.2 |
| Agent source convergence | PASS; exact Agent and authority hashes retained |
| Matrix audit | PASS: 85/85 classified |
| Focused A2D2 unit tests | PASS: 3/3 |
| Full unit suite | PASS: 220/220 |
| PostgreSQL integration | PASS: 42/42 |
| Typecheck | PASS: 0 errors |
| Lint | PASS: 1,056 files |
| `verify:quality` | PASS |
| Architecture/codebase audit | PASS: no budget exceptions |
| Production build | PASS: Next.js 16.3.8, 128 static pages |
| Docker build | PASS: pinned Node 22.16.0 Alpine |
| Docker image | `insideer-eye@sha256:d27bcb335f032ff3bc6680777590225f014d40c4df42e73c01be8b80a1fd561a` |
| Authenticated browser acceptance | PASS for A2D2 source/API/UI fixtures |

`npm run format:check` is not an A2D2 acceptance gate and remains affected by
the pre-existing repository baseline: Windows wildcard literals and 690
unrelated formatting diagnostics. No broad formatting rewrite was performed.

## Immutability And Handoff

**AGENT/H13 MODIFIED: NO**

**READY TO RESUME IAM-C.1: YES**

This readiness means the scoped A2D2 P0/P1 Dashboard closure and regression
gates are complete. It does not convert the documented P2 requirements or
`LIVE_UNVERIFIED` rows into live proof. IAM-C.1 was not started.

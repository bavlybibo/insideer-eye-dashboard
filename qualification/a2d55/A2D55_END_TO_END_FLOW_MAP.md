# A2D5.5 End-to-End Flow Map

Date: 2026-10-21

## Shared authority boundary

Every Agent route authenticates the device identity and full tenant, organization, and environment scope before schema validation. Dashboard writes use `PostgresAgentControlPlaneRepository` or a bounded domain repository. PostgreSQL RLS is enabled and forced on customer-scoped operational tables. Read models are returned through typed services and rendered without inventing missing provider, receipt, or verification truth.

| Path | Agent producer and serialization | Transport, API, validation | Service, repository, PostgreSQL | Read model and rendered UI |
| --- | --- | --- | --- | --- |
| Heartbeat | `src/runtime/heartbeat.rs`, `src/client/setup_telemetry.rs`, `src/models/identity_heartbeat.rs`; heartbeat schema 1.3 | Authenticated POST `/api/agent/v1/heartbeat`; `agentHeartbeatSchema`; authority-bound-v2 receipt | `processAgentHeartbeat`; Postgres Agent repository; `managed_agents`, `agent_heartbeats`, audit/receipt state | Fleet and Agent Detail read models; `/agents`, `/agents/[agentId]`, `/endpoint-control` |
| Telemetry | Sensor parts -> `src/runtime/event_delivery.rs`; normalized event batch | Authenticated bounded POST `/api/agent/v1/events/batch`; `agentEventBatchSchema` | `ingestAgentEventBatch`; immutable event write plus processing ledger; `telemetry_events`, `telemetry_processing_state`, recovery index | Alerts, incidents, hunting, graph, user and endpoint projections |
| Session presence | `src/session_presence.rs`, service session-change handling; additive heartbeat 1.3 capability/state | Heartbeat path; typed sensor/capability validation | Heartbeat service and Agent repository; current Agent/heartbeat records | Read-only User Context and sensor state in Endpoint Control and Agent Detail |
| Process inventory | `src/sensors/parts/process_activity.rs`; exact process identity includes PID plus observed start time | Telemetry batch; bounded normalized event schema | Telemetry ingestion and endpoint-intelligence projection; `telemetry_events` | Endpoint current-process reconciliation, timeline, hunting and response targeting |
| USB inventory | `src/sensors/parts/usb.rs`; authoritative current snapshot separated from history | Heartbeat/telemetry contracts plus endpoint observation APIs | Agent snapshot/history persistence through scoped repository records | Endpoint Control USB current/history views and governed USB response readiness |
| Behavior/file events | `src/sensors/parts/file_activity.rs`, removable-transfer provider, `BehaviorContextV1` | Telemetry batch; optional additive behavior context, fail-closed enum handling | Telemetry ingestion plus DetectionEvidenceV1 and file-policy evaluation; `telemetry_events` | Alerts, incidents, hunting and Files/Data Movement surfaces retain OBSERVED/CORRELATED truth |
| Policy fetch | `src/runtime/policy.rs`, client policy fetch and verified receipt handling | GET `/api/agent/v1/policy`; authenticated scope, ETag and authority receipt | `getAgentPolicy`; scoped policy repository and published policy versions | Agent policy/readiness and Policies surfaces; unknown or stale authority is not healthy |
| Command delivery | `src/runtime/commands.rs`; signed typed command envelope | GET `/api/agent/v1/commands` or bounded wait; query schema and rate guard | `listCommandsForAgent`; `command-store.ts`; `agent_commands` with delivery leases | Command queue, Agent Detail and Endpoint Control show QUEUED/DELIVERED separately |
| Command acknowledgement | Runtime command executor emits typed acknowledgement | POST `/api/agent/v1/commands/[commandId]/ack`; route/body schemas | `acknowledgeAgentCommand`; atomic state transition plus `agent_command_events` | Operator history shows acknowledgement, not completion |
| Command result | Governed executor emits result and verification evidence | POST `/api/agent/v1/commands/[commandId]/result`; result schema | `completeAgentCommand`; result verification and atomic terminal transition | SUCCEEDED/FAILED/UNVERIFIED remain distinct; dispatch alone never renders DONE |
| Support state | `src/runtime/support_sync.rs` and support client models | `/api/agent/v1/support/wait`, messages, receipts and session routes; delta-v2 with bounded legacy fallback | `agent-support-sync.service.ts`; support repositories; `support_tickets`, messages, receipts, history, sessions and realtime cursor | `/support` queue, selected case, chronology and endpoint verification remain separate |
| Incident linkage | Agent telemetry carries stable event, entity, causality and detection identifiers | Telemetry ingestion and incident/case APIs | Endpoint intelligence, detection evidence and incident-case services; immutable source telemetry plus case activity | `/incidents`, alert detail, hunting and graph preserve source links and chronology |
| File Policy match/receipt | Behavior/file event with policy-relevant bounded metadata | Telemetry batch and governed command receipt | File Policy service and `file-policy.repository.ts`; `file_policies`, `file_policy_matches`, command binding | Policies, Endpoint Control and incident context show match, command and verified result separately |

## Ordering and idempotency

- Event IDs and sequence identity reject malformed identity and preserve duplicate delivery as duplicate, not a second authoritative event.
- Command state transitions use current-state checks and append command events; result verification is independent from dispatch.
- Heartbeats retain observed and received time separately. Older observations do not overwrite newer current truth.
- Policy authority is digest, audience, scope and time bound. An ETag 304 does not fabricate renewed authority.
- Support delta cursors are monotonic and scoped; snapshot fallback is explicit for malformed, future or expired cursors.
- File Policy matches are unique to scoped policy revision plus source event and do not manufacture exact file provenance.

## Failure behavior

Validation failures return typed 4xx responses. Authentication, tenant mismatch, unknown enums, stale receipts, incomplete command proof and provider-unavailable states fail closed. Recovery queues are bounded and observable; a stored telemetry event is not reported fully processed until its processing ledger is complete.

# P2.1 Connected Experience — Dashboard / RC15 Agent

## Authority and compatibility

The Dashboard mirrors the external Agent's Contract Authority 1.3 snapshot byte-for-byte. RC15-aware Agents request `support-delta-v2`; older Agents continue to receive `support-wait-v1`. Additive heartbeat receipt fields do not require older clients to parse them.

## Delta architecture

Migration `039_agent_support_delta_sync.sql` adds an identifier-only `agent_support_changes` stream and a durable `agent_support_change_heads` high watermark. Source Support content remains in the normalized canonical Support tables. Every pointer and hydration query is constrained by tenant, organization, environment and Agent.

The high watermark intentionally survives pointer retention cleanup. This lets the server distinguish an actually empty stream from an expired client cursor even after all older pointers have been pruned. Existing Support tickets/messages/remote sessions are bootstrapped as upsert pointers during the migration.

A cursor can be `continuous` or `snapshot_required`. Zero on a never-advanced empty stream is continuous. Initial state with an existing stream, malformed/future cursors, or cursors older than the retained continuity boundary require a full snapshot before the Agent rebases.

Delta reads compute retained bounds and change rows together, cap a response to 500 change pointers, compact repeated changes by entity identifier, and hydrate only the resulting current entities. Retention cleanup is a separate bounded `FOR UPDATE SKIP LOCKED` operation; reads do not delete rows.

## Heartbeat and tracing

Every heartbeat response includes an `authority-bound-v1` receipt bound to heartbeat ID, correlation ID, Authority 1.3 and the exact bundle SHA-256. API responses echo independent `X-Request-ID` and `X-Correlation-ID` metadata. RC15 Agents keep correlation stable for a logical retry sequence and issue a new request ID per attempt.

## Qualification in this package

- P2.1 Connected Experience audit: 53/53 PASS.
- Agent 0.20 R7 compatibility audit: 22/22 PASS.
- Agent 0.19.1 Dashboard integration audit: 190/190 PASS after repairing a stale validator that still expected the bounded-body implementation inline.
- External Agent boundary: 44/44 PASS.
- Multi-tenant auth: 23/23 PASS.
- Support query: 22/22 PASS.
- Support realtime: 25/25 PASS.
- Service Desk R7: 34/34 PASS.
- Dashboard unit tests: 93/93 PASS, including four new cursor-continuity tests.

The full repository `audit:source` still reaches pre-existing baseline codebase-audit debt unrelated to P2.1: five committed qualification log files and three previously unreferenced source modules. Those were already present in the supplied Dashboard baseline and were not deleted or disguised as part of RC15.

Live PostgreSQL migration/RLS behavior, Next production build and end-to-end Agent↔Dashboard runtime are still production-environment evidence gates.

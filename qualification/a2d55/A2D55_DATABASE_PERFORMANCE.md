# A2D5.5 Database Performance Review

Date: 2026-10-21

## Runtime readback

| Signal | Observed |
| --- | ---: |
| PostgreSQL | 16.14 |
| Database size | 18,119,703 bytes |
| User tables | 123 |
| Estimated live/dead tuples | 968 / 394 |
| Non-system indexes | 355 |
| `max_connections` | 100 |
| Connections at sample | 14 total, 1 active, 8 idle |
| Transactions older than 30 seconds | 0 |
| Lock waiters | 0 |

The dataset is qualification-sized, so absolute latency is not presented as a large-production forecast.

## Query and index review

- Critical workspace requests were exercised through the authenticated browser matrix: Home, Incidents, Support, Endpoint Control, Agents, Hunting, Exposure, Entity Graph, Settings, Platform Health, Alerts and Detection Lab.
- Existing indexes cover scoped heartbeat recency, command state/delivery leases, telemetry entity/time lookup, support keyset pagination and FTS, incident/case chronology, realtime cursors and File Policy match recency.
- Sequential scans observed during review were on small qualification tables. No plan demonstrated a pathological scan or justified a speculative index.
- No index was added. Therefore there is no extra write amplification or storage tradeoff introduced by A2D5.5.
- `pg_stat_statements` SQL text capture was not enabled in this local runtime. Review used repository/query source, runtime request behavior, table/index statistics and lock/connection readback.

## RLS and transactions

- Customer operational tables use tenant, organization and environment scope with forced RLS where declared by migration authority.
- Scheduler recovery claims only routing metadata and re-enters customer scope before reading telemetry.
- Command transitions, support lifecycle changes, policy writes and receipts use bounded repository transactions or compare-and-set transitions.
- A failed multi-step mutation is not rendered complete without the terminal persisted state or receipt.
- No RLS weakening, authorization bypass or audit reduction was introduced for performance.

## Pool review

The runtime, scheduler and qualification roles use bounded singleton pools with connection, idle, statement, lock and idle-transaction timeouts plus bounded connection lifetime. No request-created pool pattern or scheduler starvation was found. The sampled connection state showed no long transaction or lock backlog.

## Acceptance

No proven pathological SQL path, N+1 request storm, connection leak or lock defect was found at the available dataset size. Large-data query-plan validation remains a future environment-scale exercise, not an unresolved P0/P1 defect.

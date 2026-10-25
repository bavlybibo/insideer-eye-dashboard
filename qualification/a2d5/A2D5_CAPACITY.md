# A2D5 P1 Capacity And Soak

Date: 2026-10-19
Topology: disposable single-node qualification deployment

## Observed workload

The bounded read-only smoke window ran for 60 seconds with 24 readiness samples
and no request failures. Readiness p95 was 146 ms. Database connections remained
8 to 8 and the recovery queue remained zero. Container memory changed as follows:

| Service | Start | End |
| --- | ---: | ---: |
| Dashboard | 64.82 MiB | 66.44 MiB |
| PostgreSQL | 39.62 MiB | 40.80 MiB |
| Scheduler | 15.14 MiB | 15.96 MiB |

A separate explicitly synthetic backlog drill inserted 1,001 disposable
recovery rows. Readiness returned HTTP 503 with `degraded`, the rows were
deleted, and readiness recovered in 2 seconds. No accepted live data was used.

## Qualification boundary

This is a short smoke and failure-semantics observation. It is not a meaningful
maximum-agent, heartbeat-rate, event-ingestion, policy-latency, or long-duration
soak qualification. No long-term memory, connection-leak, scheduler-drift, or
enterprise-capacity claim is made. Therefore the capacity/soak acceptance gate
remains `PARTIAL` and blocks a software production-candidate PASS.


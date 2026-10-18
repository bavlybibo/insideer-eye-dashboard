# A2D5 P1 Capacity And Soak

Date: 2026-10-18  
Topology: supported single-node qualification deployment

## Method

Use only synthetic, labeled traffic against disposable infrastructure. Record
the exact image and database identities, workload shape, duration, host resource
context, API latency, ingestion latency, error rate, scheduler duration, queue
or backlog behavior, database connections, and container CPU/memory.

The operating envelope is an observed qualification boundary, not a maximum,
SLA, SLO, HA statement, or enterprise-scale claim. Select load from the host's
measured headroom and stop before resource exhaustion can affect unrelated work.

## Acceptance

- Readiness remains truthful throughout the bounded load.
- Error rate and latency are reported rather than hidden by retries.
- Memory, connection count, scheduler drift, and backlog show no unbounded
  growth during the measured window.
- The report states the actual soak duration and never extrapolates short-run
  stability into long-term production stability.

Exact measured workload and observations are written after the disposable drill
to ignored qualification evidence and summarized in the final P1 report.


# A2D5 P0 Deployment Qualification

Date: 2026-10-18
Environment: isolated `qualification` profile
State: PASS

## Exact Topology

- Compose project: `insideer-eye-a2d5-p0`
- Dashboard: pinned Node `22.16.0` image, non-root user `insideer`
- PostgreSQL: digest-pinned PostgreSQL 16 Alpine
- Published endpoint: loopback `127.0.0.1:3125`
- Separate one-shot jobs: role bootstrap, migration, role grants
- Separate long-running processes: Dashboard and scheduler

This topology is production-like evidence for P0 control behavior. It is not
production infrastructure and has no claim of HA, external TLS, or external
secret durability.

## Observed Results

| Gate | Result |
| --- | --- |
| Pinned toolchain build | PASS |
| Role bootstrap | exited `0` |
| Migration job | exited `0` |
| Role-grant job | exited `0` |
| Migration ledger | 47 files; head `047_a2d4_p1_file_policy_v1.sql` |
| Runtime role | NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE |
| Scheduler role | NOSUPERUSER, BYPASSRLS, NOCREATEROLE; routing-only grants |
| Unexpected scheduler table privileges | 0 |
| Scoped RLS | 111/111 FORCE RLS; 111/111 policy-backed |
| Scheduler heartbeat | observed and healthy |
| Scheduler logs | structured start and completed-cycle records |
| Liveness/readiness | Dashboard healthy; API status `ready` |
| Container boundary | non-root runtime, all capabilities dropped, no-new-privileges |
| Repeated deployment jobs | idempotent PASS |

The scheduler healthcheck is explicitly disabled because it runs a worker, not
an HTTP server. Dashboard readiness remains the traffic-admission authority and
requires a fresh healthy scheduler heartbeat.

## Limits

No controlled Agent was enrolled into this disposable database, so live Agent
reconnection was not exercised. The accepted Agent reconnect/offline behavior
and exact source identity were preserved. Real ingress, OIDC, SCIM, immutable
backup delivery, external monitoring, and production secret stores require
deployment-specific qualification.

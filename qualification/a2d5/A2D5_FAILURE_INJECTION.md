# A2D5 P1 Failure Injection

Date: 2026-10-18  
Boundary: disposable production-like infrastructure only

## Matrix

| Injection | Required result |
| --- | --- |
| Dashboard/container restart | Process returns through liveness to truthful readiness; no false green during startup. |
| Temporary PostgreSQL outage | Readiness rejects traffic while liveness continues to describe process life. |
| Scheduler stop/recovery | Platform state becomes degraded or unready per contract and recovers only after a fresh heartbeat. |
| Telemetry backlog | Bounded backlog is visible and recovers without silent loss claims. |
| Bad production configuration | Startup fails closed with actionable, redacted diagnostics. |
| Invalid proxy secret | Protected traffic is rejected; no trust fallback. |
| Invalid DB TLS mode | Production validation rejects it before service acceptance. |
| Failed disposable migration | Migration transaction and readiness fail; no partial-ready state. |
| Backup destination failure | Backup is not declared successful and retention does not remove trusted copies. |
| Wrong key/corrupt backup/missing manifest/hash mismatch | Restore fails before data is accepted. |
| Missing/invalid OIDC authority | Production does not fall back to development local authentication. |

Failures must be observable, diagnosable, and recoverable where designed. Logs
and evidence must remain secret-free. Exact commands, timestamps, and results are
kept under ignored qualification evidence.


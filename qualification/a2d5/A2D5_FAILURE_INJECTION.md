# A2D5 P1 Failure Injection

Date: 2026-10-19
Boundary: isolated `insideer-eye-a2d5-p1` infrastructure only

| Injection | Observed result | State |
| --- | --- | --- |
| Dashboard/container restart | Returned to truthful readiness | PASS |
| PostgreSQL stop | Liveness 200; readiness 503/`unhealthy`; ready 2 seconds after restart | PASS |
| Scheduler stop | Readiness became 503/`unhealthy` after freshness expiry and recovered after restart | PASS |
| Recovery backlog | 1,001 synthetic rows produced 503/`degraded`; ready 2 seconds after cleanup | PASS |
| Short proxy secret with proxy trust enabled | Strict startup validation rejected it | PASS |
| Production `DATABASE_SSL=require` | Rejected; production requires `verify-full` | PASS |
| Missing auth authority | Rejected with no local-development fallback | PASS |
| Malformed OIDC authority | Rejected invalid issuer, missing secret, and missing host allowlist | PASS |
| Forced migration SQL error | Transaction failed and partial table remained absent | PASS |
| Backup target is a file | Rejected with an explicit directory-path diagnostic | PASS |
| Missing manifest/hash mismatch/wrong key/corrupt ciphertext | Rejected before restore acceptance | PASS |
| External IdP outage/rotation | No real provider authority was available | BLOCKED_EXTERNAL_AUTHORITY |

All synthetic database rows were removed. The primary Dashboard runtime, FOX,
production data, P0 snapshots, and H13 were not touched. Logs and tracked source
contain no qualification credentials.


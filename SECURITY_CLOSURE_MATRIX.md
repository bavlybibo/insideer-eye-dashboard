# Dashboard Security Closure Matrix — Closure Pass 5

| Finding / risk | Closure state | Evidence | Remaining proof |
|---|---|---|---|
| Application-clock distributed ownership/scheduling | Source closed | STATIC | Execute PostgreSQL failure injection |
| Global remediation-provider super credential | Source closed | STATIC/UNIT | Execute migrated PostgreSQL tenant/scope tests |
| Unbounded request body buffering | Closed in source/tests | UNIT | Production load/soak |
| Unbounded/spoofable rate-limit keying | Closed in source/tests | UNIT | Multi-instance production load where applicable |
| Spoofed mTLS identity headers | Source closed | UNIT | Real ingress strip/inject/bypass qualification |
| Immutable proxy hop secret | Closed in source/tests | UNIT | Exercise rotation at ingress operationally |
| Ambiguous certificate serial handling | Closed in source/tests | UNIT | Real certificate issuance/rotation/revocation |
| Stale Fleet bearer-era readiness | Closed | STATIC/UNIT | None beyond external mTLS qualification |
| Custom OIDC cryptographic/protocol implementation | Open | FAIL | Replace with maintained declared JOSE/OIDC dependency |
| Missing reproducible npm lockfile | Open | FAIL | Generate via npm with registry access and perform clean build |
| PostgreSQL lease/retry failure behavior | Harness ready | BLOCKED | Execute on real PostgreSQL |
| Agent Session Bridge v2 target/native behavior | External component blocker | BLOCKED | Windows compile/native evidence from Agent repository |

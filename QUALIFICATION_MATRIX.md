# Dashboard Qualification Matrix — Closure Pass 5

| Control | Evidence | Result | Current truth |
|---|---|---:|---|
| Unit regression suite | UNIT | PASS | 89/89 project-script tests pass |
| BUILD-LOCKFILE | STATIC/BUILD | FAIL | `package-lock.json` absent; no fabricated lockfile |
| Clean npm install/build | BUILD | NOT RUN | lockfile prerequisite failed |
| Patched Next.js baseline | STATIC | PASS | package manifest remains on patched 16.3.x baseline |
| DB-authoritative leases/scheduling | STATIC | PASS | authoritative distributed timestamps derive from PostgreSQL |
| PostgreSQL failure injection | INTEGRATION | BLOCKED | no PostgreSQL runtime in this environment |
| Provider scoped identity/lifecycle | STATIC/UNIT | PASS | issue/rotate/revoke/expiry/grace/audit source paths present |
| Bounded request body | STATIC/UNIT | PASS | streaming bounded reader is authoritative external-body primitive |
| Bounded rate limiting | STATIC/UNIT | PASS | bounded TTL/cardinality policy and trusted address extraction |
| Strict CSP source design | STATIC | PASS | nonce/strict source design retained |
| OIDC mature library | STATIC | FAIL | isolated custom verifier remains pending declared JOSE/OIDC dependency |
| Agent auth explicit mode | STATIC/UNIT | PASS | production `mtls-proxy`, explicit legacy mode, no silent fallback |
| Trusted ingress boundary | STATIC/UNIT | PASS | declared boundary + hop authentication required before peer headers are trusted |
| Proxy shared-secret rotation | UNIT | PASS | current + one expiring previous key; expired/wrong/empty rejected |
| Device fingerprint/serial binding | UNIT | PASS | fingerprint canonical; stored serial requires matching peer serial |
| Real mTLS ingress/CA | INTEGRATION | BLOCKED | needs real TLS termination, strip/inject, revocation and bypass tests |
| Fleet readiness runtime truth | STATIC/UNIT | PASS | readiness derives from actual auth mode; stale bearer-era copy removed |
| Cross-component security posture | STATIC | PASS | Dashboard/Agent contract reconciles provenance/deployment/native truth |
| Agent Windows target compile | TARGET-COMPILE | BLOCKED | no Rust/Windows toolchain here |
| Agent native Session Bridge | NATIVE | BLOCKED | no Windows qualification host here |
| Platform soak | SOAK | BLOCKED | external long-duration infrastructure required |

**Verdict: NOT QUALIFIED**

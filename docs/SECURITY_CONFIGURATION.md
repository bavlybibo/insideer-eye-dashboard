# Security Configuration

## Trust boundaries

Browser TLS terminates at an operator-controlled ingress. When trusted proxy
mode is enabled, the proxy must strip caller-supplied identity headers, add the
authenticated boundary secret, and prevent direct access to the application.
Production origins and OIDC endpoints use HTTPS and exact host allowlists.

Dashboard-to-PostgreSQL traffic uses `DATABASE_SSL=verify-full`. The database
certificate must chain to the runtime host trust store and match the configured
database hostname. `require` encrypts without certificate verification and is
not accepted for staging or production. `disable` is limited to isolated
loopback qualification.

Agent ingress uses the existing per-device identity, mTLS-proxy, revocation,
rotation, and signed-command contracts. P0 does not claim hardware-bound TLS;
the current transport key remains PEM/rustls-backed.

## Secret ownership

| Secret | Owner | Runtime boundary | Rotation/recovery |
| --- | --- | --- | --- |
| Database owner URL | Database operator | Migrator only | Rotate after exposure; never mount in app |
| Runtime/scheduler URLs | Database operator | Named process only | Rotate principal password and restart process |
| `AUTH_SECRET` | Application security | Dashboard only | Coordinated session invalidation |
| OIDC client secret | Identity team | Dashboard only | Overlap at IdP, update secret store, verify login |
| Proxy shared secret | Platform security | Proxy and Dashboard | Use previous-secret overlap and expiry controls |
| Scheduler token | Platform security | Dashboard and scheduler | Rotate both endpoints, verify heartbeat |
| Backup data key | Backup/KMS owner | Backup/restore job only | Preserve old key for retained archives |
| Agent command key | Endpoint security | Command signer only | Rotate key ID and trusted public authority |
| SCIM token | Identity team | SCIM ingress | Store digest only; revoke and replace |

Secrets are injected by the deployment authority, excluded from source,
screenshots, logs, evidence, and image layers, and revoked after suspected
exposure. Recovery procedures must test access without printing secret values.

## Environment isolation

Development and qualification credentials, collectors, fixtures, efficacy
tokens, and harness variables are rejected by staging/production validation.
Unknown product-scoped configuration is rejected. Break-glass is disabled by
default in production and, when provisioned, is reason-bound, short-lived, and
audited. Qualification features are not production capabilities.

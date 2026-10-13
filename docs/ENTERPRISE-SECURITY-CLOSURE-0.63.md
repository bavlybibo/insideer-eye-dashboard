# Enterprise Security Closure — 0.63

## Purpose

0.63 closes the infrastructure and governance gaps that must not be hidden behind an “Enterprise” label. It is intentionally a trust-boundary release rather than a new SOC feature release.

## Database isolation

Migration `020_enterprise_security_closure.sql` creates an authoritative `platform_table_classification` inventory and classifies every base table by the columns it actually owns:

- `global` — no tenant row scope; deployment-level metadata/cache/pre-auth tables only.
- `tenant` — rows carry `tenant_id`.
- `organization` — rows carry tenant + organization.
- `environment` — rows carry tenant + organization + environment.

All scoped tables receive `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. The application runtime role is `NOSUPERUSER / NOBYPASSRLS` and every protected access path must set exact scope through transaction-local PostgreSQL settings.

Agent enrollment/key/bootstrap lookups are not opened globally. They use exact opaque identifiers in transaction-local settings and narrow RLS policies before the full endpoint scope is known.

## Routing-only scheduler role

Cross-tenant discovery is limited to payload-minimal indexes:

- `detection_rule_schedule_index`
- `remediation_provider_queue_index`
- `integration_schedule_index`
- `hunting_schedule_index`

`insideer_scheduler` intentionally has `BYPASSRLS`, but it has only SELECT/UPDATE privileges on those routing indexes. Query/rule content, remediation payloads, connector configuration, audit data and customer telemetry remain inaccessible to that role. A worker claims routing metadata, then re-enters the exact tenant/organization/environment using the normal runtime role before loading protected content.

## Encryption and keys

Database/storage encryption at rest is treated as an external deployment control because an application process cannot prove that the Docker host, cloud block storage or managed database is encrypted merely by reading application configuration.

The platform therefore reports:

- provider/control name (`DATA_AT_REST_PROVIDER`),
- operator evidence/reference (`DATA_AT_REST_REFERENCE`),
- and no green “encrypted” claim based solely on application state.

Backup archives are different: the product itself can enforce cryptographic protection. New backups are encrypted with AES-256-GCM before the plaintext archive is retained. The encrypted file is bound to a key ID and ciphertext/plaintext SHA-256 evidence. Restore authenticates the GCM tag and plaintext hash before `pg_restore`.

The bundled loopback profile may generate a local development data key. Production validation requires a declared external KMS/secret-manager provider and explicit key ID/key material injection. Rotating the configured key produces new backups under the new key ID; old key material must remain recoverable for retained archives until their retention period ends.

## Restore authorization

Production restore requires a short-lived `platform_restore_authorizations` record bound to:

- exact backup SHA-256,
- target database,
- requester,
- request reason,
- expiry,
- a different approver and approval reason.

The request is accepted only for a verified encrypted backup receipt whose ciphertext SHA-256 matches exactly. The restore script rejects self-approval, expired authorization and mismatched backup identity. It performs an isolated test restore and a fresh encrypted safety backup before the database swap, then consumes the authorization and records the resulting restore receipt.

## Service accounts and credential rotation

Service-account tokens use `ie_sa_<keyId>.<secret>`. Only a SHA-256 digest is stored. The secret is returned once, credentials are expiring, rotation revokes the prior active credential, and only a fixed read-only permission allowlist can be granted. Service accounts cannot manage service accounts or inherit a human administrator role.

General platform secret rotation is deployment-owned. `SECRET_ROTATION_POLICY_DAYS` is a posture target, not proof that an external KMS, OIDC provider or connector secret was rotated. External secret-manager/KMS evidence remains an operator/deployment responsibility.

## Sessions and break glass

Administrators can revoke one session or all active sessions for a user; revocation records actor, reason and timestamp. Local break-glass login requires an emergency reason when governance is enabled, forces `rememberMe=false`, uses a bounded short session and produces a dedicated audit event.

## Retention and legal hold

Retention policies are scope-bound and data-class specific. Destructive execution is disabled by default and requires explicit deployment enablement plus an exact confirmation string. Active legal holds block deletion for the protected data class. `security_audit` is append-only and is never deleted by the application retention executor.

## Tamper-evident and immutable audit export

Audit export canonicalizes each audit event, hashes it, chains each event hash to the previous chain value and emits a manifest SHA-256 plus chain root. This makes exported evidence tamper-evident.

Tamper-evident is not the same as immutable. The product does not claim WORM/retention-lock immutability merely because a hash exists or a target URI is configured. External immutable-storage attestation must be produced by the deployment/storage integration before an export can be presented as externally immutable.

## HA truth

The bundled Compose topology is `single-node`. It is never shown as HA because PostgreSQL happens to expose replication-related views.

`external-ha` posture requires all of the following evidence:

- an explicit external HA deployment mode,
- at least two application instances,
- a configured database read path,
- observed PostgreSQL replication/recovery evidence,
- an operator reference describing the external HA topology.

This is posture evidence, not an HA orchestrator. 0.63 does not provision Patroni, Kubernetes, cloud database failover or a load balancer.

# Deployment

The bundled Docker Compose topology is a truthful **single-node** deployment. External HA is recognized only when multiple application instances, an external database/read path, replication evidence and an operator topology reference are present.

Production requires PostgreSQL runtime isolation, `DATABASE_RLS_MODE=enforced-all`, explicit origins, secure cookies behind HTTPS, OIDC or explicit short-lived break-glass access, encrypted backup policy, and the canonical `PLATFORM_SCHEDULER_TOKEN`.

Optional identity/device providers default to disabled. Data Fabric connectors are configured from the Data Fabric workspace. OpenTelemetry configuration describes platform observability and is separate from OCSF/canonical security-event semantics.

`SETUP-LIVE.ps1` preserves the PostgreSQL volume and existing Agent enrollment. `VERIFY-INSIDEER-EYE.ps1` is the dependency-backed build gate. Enterprise GA additionally requires live at-rest, backup/restore and immutable-audit evidence; source checks alone are insufficient.

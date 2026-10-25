# Open Data Fabric — 0.62

## Authority model

The Data Fabric does not replace endpoint, IAM, incident or exposure authorities. It adds normalized third-party evidence with source provenance. Endpoint observations remain endpoint observations; external vulnerability findings do not become applicability proof unless the exposure/remediation domain independently proves software applicability.

## OCSF boundary

INSIDEER EYE maps supported third-party security events to OCSF class/category identifiers and keeps the original source event ID, connector identity, mapping version and payload hash. This is an **OCSF-aligned mapping layer**, not a claim that every optional OCSF attribute is populated or that arbitrary vendor payloads are retained verbatim.

Canonical classes currently include Authentication (3002), Account Change (3001), Network Activity (4001), DNS Activity (4003), API Activity (6003), Vulnerability Finding (2002), Detection Finding (2004) and Incident Finding (2005).

## OpenTelemetry boundary

OpenTelemetry is platform observability: application/runtime traces, metrics and logs. It is not the security event schema and does not receive canonical event bodies by design. The current source detects external OTel SDK/exporter configuration through standard `OTEL_*` environment variables but does not bundle a new JavaScript OTel SDK dependency into this release.

## Connector safety

- Polling adapters use the existing allow-listed provider HTTP client; production endpoints must be HTTPS and present in `INSIDEER_PROVIDER_ALLOWED_HOSTS`.
- Poll credentials are `env:` or external secret references. Plaintext secrets are never persisted.
- Inbound webhook/http-push connectors persist only a SHA-256 token digest and use timing-safe verification.
- Provider payloads are not retained by default. A SHA-256 provenance digest is persisted; `selected_fields` is opt-in, bounded and sensitive-key filtered.
- Duplicate source event IDs are rejected by the scoped database uniqueness constraint.
- Polling is leased through a minimal cross-scope schedule index. The index intentionally excludes connector URLs, credentials, mappings and event/delivery content.
- ServiceNow/Jira egress accepts only a fixed service-management record shape. SIEM export emits canonical or OCSF JSON and signs the outbound body with HMAC-SHA256.

## Syslog

The web application exposes a governed HTTPS push contract for an external syslog collector/forwarder. It does not open UDP/TCP 514 listeners. Deploy a dedicated collector at the network edge and forward bounded canonical events over HTTPS.

## Hunt-to-rule

`ThirdPartyEvents` is a read-only Hunting table. It exposes normalized fields such as event kind, OCSF class UID, severity, actor, device, source/destination and CVE. Existing 0.58 detection-engineering lifecycle can therefore backtest and promote rules over third-party evidence without copying those events into first-party endpoint telemetry.

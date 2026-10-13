# Integration checklist

Before enabling an external connector/provider, verify ownership, exact tenant/org/environment scope, credential source/rotation, outbound host allowlist, source-event provenance, bounded ingestion, deduplication, health/error truth, retention classification, and rollback/disable behavior.

Use Data Fabric for Entra/Okta/M365/Google/DNS/firewall/proxy/Syslog-gateway/webhook/vulnerability and ITSM/SIEM integrations. Keep endpoint execution in the Agent/remediation-provider control planes. Never copy third-party security events into endpoint telemetry simply to simplify querying.

For production, validate connector interoperability with real provider data before calling the integration available.

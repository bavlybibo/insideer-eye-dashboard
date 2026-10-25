# PROPOSED Network Contracts

Status: PROPOSED - NOT CURRENT PRODUCTION AUTHORITY

These schemas close the ambiguity left by current permissive Network view/OpenAPI shapes. They are designed for review and starter validation. Before integration, INSIDEER owners must approve identity, retention, capability, API, persistence, and compatibility semantics.

Rules shared by all records:

- Exact tenant/org/environment scope.
- RFC3339 UTC timestamps.
- Stable sensor/source/observation identities.
- Provider and quality/provenance fields.
- No packet payloads, secrets, arbitrary vendor blobs, or customer-specific examples.
- Additional properties are rejected unless explicitly modeled.

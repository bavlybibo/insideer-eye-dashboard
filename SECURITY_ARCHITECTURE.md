# Dashboard Security Architecture — Closure Pass 5

## Core trust boundaries

1. Human/browser authentication enters through the application auth adapter. OIDC cryptographic verification is currently isolated but still pending migration to a maintained declared library.
2. Agent device traffic uses an explicit authentication mode. Production source default is `mtls-proxy`; legacy bearer is an explicit compatibility mode and is never an automatic fallback.
3. In `mtls-proxy` mode, the ingress is a security boundary. The application trusts certificate metadata only after the configured network-boundary declaration and hop authentication both succeed.
4. Certificate fingerprint is the canonical device-credential key. Device, tenant, organization/environment and capability authorization are resolved from the credential record; request headers are only consistency assertions.
5. If a stored credential has a certificate serial, a peer serial is mandatory and must match after normalization.
6. Provider identities are scoped/revocable workload identities, not a global multi-tenant bearer authority.
7. PostgreSQL is authoritative for distributed leases, retry eligibility and scheduler ownership; application wall clocks are not distributed ownership truth.
8. Interactive action acknowledgement from the Agent Session Bridge is execution reporting only. Fresh Control Plane verification remains a separate remediation state transition.

## Trusted ingress shared secret

The backend hop supports one current secret and one optional previous secret with an explicit expiry. This enables bounded rotation without an indefinite dual-key state. The shared secret supplements rather than replaces a real restricted ingress/backend network boundary.

## Cross-component posture

`SECURITY_POSTURE_CONTRACT.json` is the current conceptual contract with the Agent. It records Session Bridge protocol v2, LocalSystem pipe ownership, exact-logon-SID client scope, SYSTEM-launched ephemeral one-action provenance, disabled deployment pending target/native evidence, and non-verifying acknowledgement semantics.

## Explicit non-claims

The Dashboard does not claim that source configuration proves a real firewall, reverse-proxy header stripping, certificate revocation path, PostgreSQL failure behavior, Windows target compilation, native Session Bridge execution, or soak stability.

# Security policy

INSIDEER EYE is private pre-release engineering software. The current published Windows package is an **unsigned Development Preview**. No production certification, vulnerability response SLA, general-availability support term or WCAG certification is implied.

## Report privately

Report suspected vulnerabilities to the repository owner through an owner-approved private channel. No public security email is designated. Where GitHub private vulnerability reporting is enabled, use it; otherwise contact the owner privately before sharing sensitive details. Do not publish exploit details or endpoint data in issues. Supply a minimal sanitized reproduction, component/commit, prerequisites, observed impact and evidence limits.

## Trust and data boundaries

Device credentials authenticate an endpoint within tenant, organization and environment scope. Signed command envelopes and durable nonce history protect command authority and replay boundaries; local policy still constrains effects. Windows identity and private state use DPAPI, protected ACLs, integrity checks and atomic storage. Protected local state is not a defense against a fully privileged local administrator or a claim of PPL/ELAM/kernel anti-tamper.

The Backend validates schemas, credential expiry/revocation, device binding and authenticated scope. PostgreSQL transactions, constraints and RLS preserve scoped persistence. Bootstrap, runtime, scheduler and provider-admin roles are distinct. The Dashboard must distinguish observed, stale, unavailable, synthetic and verified information. A successful listener or request does not prove complete product readiness.

Generic telemetry does not authorize arbitrary content capture. Policy-bounded visual evidence and attended operations have separate authorization/consent and privacy limits. Consult the component's detailed security model before enabling a provider; a module's presence is not native deployment qualification.

## Credentials and signing keys

Never commit tokens, session cookies, enrollment material, DPAPI files, database dumps, personal telemetry, signing private keys or secret-bearing screenshots. Examples contain placeholders, never shared default passwords. Server credentials must never enter `NEXT_PUBLIC_*` configuration. Do not copy one device's identity to another principal or machine.

If a secret enters history, stop distribution, notify the owner privately, revoke/rotate under explicit authority and prepare controlled history repair. Deleting the current file is insufficient. Runtime, enrollment, renewal and signing-key operations retain separate authorization boundaries.

## Reliability and known limits

Durable result recovery, native PostgreSQL atomicity and independent completion read-back have scoped evidence. Exactly-once external action-effect attribution remains unverified. Never replay an irreversible action or clear journal/nonce state to restore availability. Unsigned packages, Service/installer qualification, independent clean-machine testing and remote ingress acceptance remain open. Linux compatibility and simultaneous cross-platform integration are under current review.

Dependency advisories must retain package/version and build applicability evidence. The published Cargo advisory has a scoped applicability review, **not** a dependency-version fix. Do not suppress a finding or infer safety from excluded code without recording the actual build inputs.

## Detailed references

- [Architecture and trust boundaries](docs/readme/ARCHITECTURE.md)
- [Evidence, provenance and open gates](docs/readme/ENGINEERING_STATUS.md)
- [Security architecture](SECURITY_ARCHITECTURE.md) · [Security posture contract](SECURITY_POSTURE_CONTRACT.json) · [Accessibility](docs/ACCESSIBILITY.md)

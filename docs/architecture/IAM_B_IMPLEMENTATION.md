# IAM-B.1 implementation

## State and boundary

IAM-B.1 is `TARGET_ENFORCEMENT_READY`. The default authority remains `LEGACY`; `SHADOW` and explicit `TARGET` compatibility mode are configuration-only. `TARGET` requires both legacy and target authorization to allow, so target authority cannot override a legacy denial.

This milestone does not add an IAM administration UI, change Agent/H13 contracts, or begin IAM-C.

## Authorization chain

The persisted target chain is:

`principal -> identity -> tenant membership -> membership scope -> principal/group role assignment -> role -> permission -> policy handoff`

Migration `042_iam_b_shadow_authorization.sql` adds typed principals, provider identities, memberships, scopes, roles, exact permissions, assignments, and append-only authorization decisions. Migration `044_iam_b1_decision_authentication_context.sql` adds a bounded decision authentication-context summary. It permits only `interactive`, `method`, `mfa`, and `stepUpPurpose`, enforces typed values, and rejects extra fields.

Domain policy remains a mandatory handoff. An authorization allow never bypasses a domain-policy denial.

## Runtime integration

`authorization.service.ts` recognizes `LEGACY`, `SHADOW`, and `TARGET`. Missing or unknown runtime configuration safely resolves to `LEGACY`; production configuration validation rejects invalid values. API and server-page boundaries compare legacy and target results in non-legacy modes. Only `TARGET` enforces `legacy allow AND target allow`.

Sessions created in `SHADOW` or `TARGET` bind target principal, membership, and authority revision. PostgreSQL `bigint` revisions are normalized to numbers at the repository boundary before strict comparison. Authority mutations invalidate bound authority.

The protected inventory contains 39 server pages and 176 API method handlers across 138 route files: 215/215 entry points covered with zero gaps. Pages check permission before render. API handlers use the canonical `authorizeApi()` authentication, permission, and scope boundary, except the telemetry collector method which uses collector authentication plus exact collector-scope validation before ingestion.

## Identity and provisioning

OIDC verification uses exact-pinned `jose` 6.2.12 with remote JWKS and standards-based JWT verification. Target identity is the exact `(tenant, provider, issuer, subject)` binding. Email is profile data, unknown subjects fail closed, and OIDC/SCIM claims cannot create target assignments. Step-up requires the same provider, issuer, subject, and target identity.

SCIM external groups are immutable and tombstoned on deletion; nested groups are not an authority source. Break-glass principals reject external identities and group membership. Service principals remain noninteractive and restricted to service-compatible permissions.

## Enforcement status

- Implementation state: `TARGET_ENFORCEMENT_READY`
- Default runtime: `LEGACY`
- Qualified modes: `SHADOW`, `TARGET_COMPATIBILITY`
- Target enabled by default: no
- Legacy-denial compatibility veto: required
- Security semantics preserved: yes
- Ready for IAM-C: yes


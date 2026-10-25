# IAM-A Current-State Identity and Access Map

Status: Architecture baseline
Evidence date: 2026-09-27
Change class: D5 design evidence; no runtime behavior changed

## Executive finding

INSIDEER EYE has real authentication, server-side permission checks, session revocation, workload authentication, and PostgreSQL row isolation. It does not yet have a fully separated IAM domain model. The authoritative human record, `iam_users`, currently combines identity profile, account state, one role, and one tenant/organization/environment scope. Authority is calculated from that single role through a static TypeScript map.

The effective current chain is:

```text
OIDC or local break-glass authentication
  -> iam_users row
  -> one UserRole
  -> static ROLE_PERMISSIONS
  -> request-selected environment constrained to the user's tenant/organization
  -> route/page check
  -> domain validation
  -> transaction-local RLS scope
  -> operation-specific audit event
```

This is a useful RBAC foundation, but identity, principal, membership, group-derived authority, scoped assignment, and authorization decision are not independent objects.

## Source evidence map

| Concern | Authoritative implementation |
| --- | --- |
| Human session shape | `src/types/user.ts`, `src/types/insider-risk.ts` |
| Permission IDs | `src/types/auth.ts` |
| Built-in role mapping | `src/config/rbac.ts` |
| API authentication and authorization | `src/lib/api/auth.ts` |
| Session creation, freshness, revocation | `src/lib/auth/session.ts` |
| Human directory | `src/services/iam/directory.service.ts`, migration `013_enterprise_iam_platform.sql` |
| OIDC | `src/lib/auth/oidc.ts`, `oidc-flow-helpers.ts`, `oidc-token-verifier.ts` |
| Local break-glass | `src/lib/auth/provider.ts`, `src/app/api/auth/login/route.ts` |
| SCIM | `src/lib/auth/scim.ts`, `src/services/iam/scim.service.ts`, `src/app/scim/v2/**` |
| Groups | `src/services/iam/group-directory.service.ts` |
| Service accounts | `src/services/platform/service-account.service.ts`, `src/lib/api/service-account-auth.ts` |
| Endpoint identity linkage | `src/services/identity-link.service.ts`, `src/repositories/identity-link.repository.ts` |
| RLS entry points | `src/repositories/postgres-insider-risk/rls.ts` |
| Database roles | `database/runtime-role-grants.sql`, `database/scheduler-role-grants.sql`, `database/provider-admin-role-grants.sql` |
| Security audit | `src/services/insider-risk/audit.service.ts`, `security_audit_events` |
| Session administration | `src/services/platform/session-governance.service.ts` |
| Response policy | `src/services/insider-risk/response/**` and response API routes |

## Identity

### Local identities

There is no ordinary local employee password directory. Local authentication is an explicitly enabled emergency path controlled by `LOCAL_AUTH_BREAK_GLASS_ENABLED` and `LOCAL_AUTH_ACCOUNTS_JSON`. The configured record contains an scrypt password hash and a complete `SessionUser`, including its role and scope. A successful login upserts an `iam_users` row with source `local_break_glass`.

### OIDC identities

OIDC uses Authorization Code flow with PKCE, state, nonce, discovery, an algorithm allowlist, issuer/audience/time validation, and a tenant-specific configuration boundary. `(issuer, subject)` is the durable OIDC key. Email is also used for first-link discovery when no `(issuer, subject)` row exists.

OIDC group claims are interpreted through configured `ROLE_MAP_JSON`. Zero or one mapped role is accepted; multiple mapped roles fail closed. In the default `login` synchronization mode, that mapped role is written to `iam_users.role` on login. This is explicit mapping rather than blind use of an arbitrary role string, but it still makes an authentication claim path an authorization mutation path.

The application-facing verifier is isolated behind `OidcTokenVerifier`, but `OIDC_MIGRATION.md` records that the maintained, declared JOSE/OIDC library migration remains incomplete. The current verifier is therefore a known implementation risk, not a target architectural pattern.

### SCIM identities

SCIM 2.0 Users and Groups already exist. Bearer-token configuration binds each SCIM client to one tenant/organization/environment. User provisioning can create, replace, patch, activate, suspend, and mutate the single product role through the SCIM `roles` attribute. Group membership is persisted but does not currently grant authority.

### Administrative identities

The schema allows source `admin`, but the current product does not expose a general authoritative user-management write path. Operational user actions deliberately return provider-unavailable responses when no external identity provider owns the requested change.

### Observed endpoint identities

Endpoint-observed people are not IAM users. They are represented by endpoint user keys and may be linked to `iam_users` through `endpoint_identity_links`. Exact normalized user-name matches are linked automatically when unique; ambiguous matches enter review; explicit links require `users.manage` and are audited. The merged User 360 projection preserves field authority: directory data owns identity and account fields, while endpoint observations own devices, activity, and risk.

An endpoint observation never authenticates, receives a session, or receives permissions. That boundary is correct and must remain explicit.

### Workload identities

- API service accounts have their own table, scoped read-only permission allowlist, owner, state, expiring credentials, revocation, rotation, one-time secret display, and digest-only persistence.
- Agents use domain-specific enrollment and credential authentication. They are not human IAM users and do not consume `ROLE_PERMISSIONS`.
- Remediation providers and integration connectors have separate credential and capability boundaries.
- Scheduled workers authenticate with a platform scheduler token and use a separate routing-only database role.
- System actors appear in audit and workflow histories but are not represented by a common principal record.

## Authentication

### Providers

1. Enterprise OIDC is the normal interactive provider.
2. Local password authentication is reserved for configured break-glass accounts.
3. SCIM bearer tokens authenticate provisioning clients, not interactive users.
4. API service-account bearer credentials authenticate non-interactive clients.
5. Agents, providers, connectors, and schedulers use dedicated domain authentication.

### Session creation

Interactive sessions use an opaque 256-bit random token. Only its SHA-256 digest is persisted. The cookie is HTTP-only, SameSite Lax, high priority, and secure when the configured origin requires HTTPS.

Normal absolute lifetime is eight hours; remembered sessions are capped at fourteen days. Default idle lifetimes are thirty minutes and eight hours respectively. Break-glass is never remembered and is bounded to 5-60 minutes, defaulting to 30 minutes.

### Claims and assurance

The session stores authentication method, authentication time, normalized AMR, optional ACR, MFA result, whether `auth_time` was provider-verified, and step-up purpose. Step-up OIDC requires the callback to resolve to the same signed-in user.

### Expiry, logout, and revocation

- Absolute and sliding idle expiry are checked server-side.
- Logout revokes the persisted token digest before clearing the cookie.
- Each IAM user has `authz_version`. A role or active-state change increments it and revokes active sessions.
- Every request re-reads the canonical IAM row in PostgreSQL mode. Missing, inactive, mismatched, or unreadable authority fails closed and revokes the session.
- Administrators with `access.manage` can list and revoke sessions within the current RLS scope.

## Authorization

### Current roles

The five stable machine keys are:

| Role | Current meaning |
| --- | --- |
| `super_admin` | Every declared permission except `employee.portal` |
| `it_admin` | Broad endpoint, support, SOC, response, policy, remediation, service-account, and settings authority |
| `soc_analyst` | SOC investigation, detection engineering, network response, incident management, evidence, and audit access |
| `it_operator` | Endpoint/support operations, commands, remote control, remediation management, and limited SOC visibility |
| `employee` | Self-service employee portal only |

The code defines 96 permission IDs. A user can hold exactly one role. There is no persisted role object, custom-role assignment, direct permission grant, scoped assignment record, role activation, or role hierarchy. `CustomRole` and `PermissionGrant` types exist but are disconnected from enforcement and persistence.

### Enforcement points

- API routes generally call `authorizeApi(permission, request)`, which authenticates, resolves scope, and checks either the human role or an explicit service-account permission.
- Server-rendered pages commonly call `hasPermission` and redirect to `/unauthorized`.
- Navigation uses the same static permission map for visibility only.
- Domain services apply additional resource, state-machine, approval, freshness, evidence, and provider checks.
- RLS is entered only after application scope selection.

Frontend visibility is not the authority boundary. API checks, direct server-component checks, domain validation, and RLS are the actual controls.

### Current route inconsistency

The shared platform layout requires authentication but does not authorize a workspace. Several server-rendered pages call scoped services without an explicit page permission check, including Analytics, application detail, and network child pages. Most API endpoints behind those surfaces are permission-gated, but direct server-side service calls do not pass through the API helper. This is a concrete UI-route authorization inconsistency and must be covered by IAM-B route assertions before dynamic roles are enabled.

### Domain authorization

Security response remains stricter than generic RBAC. Existing response workflows validate incident ownership, legal state transitions, separate request/review/execute permissions, optimistic versions, approval requirements for high-impact actions, provider acknowledgement, and same-scope verification evidence. Restore authorization already enforces a different approver from the requester. Remote support combines granular permission checks with OIDC step-up assurance.

These controls are domain policy and must not be replaced by generic role membership.

## Scope

The enforced data scope is the exact triple:

```text
tenant_id / organization_id / environment_id
```

Tenant authentication is selected from a hostname registry. A session user contains one default triple. API callers may request another configured environment through `x-environment-id`, but only when it belongs to the same tenant and organization as the user. Consequently, the current role is effectively valid in every environment present in the static control-plane registry for that tenant and organization, not only the environment stored on `iam_users`.

No role-assignment object records this effective multi-environment reach. Resource-specific authorization is implemented by domain services rather than generic IAM scope.

## Database and RLS

- Customer-data tables are classified and protected with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- `insideer_runtime` is `NOSUPERUSER` and `NOBYPASSRLS`. Repository code sets transaction-local tenant, organization, and environment values before protected access.
- Session, OIDC transaction, agent credential, and service-account credential bootstrap lookups use narrowly scoped exact-key RLS settings before normal scope is known.
- `insideer_scheduler` is the sole intentional `BYPASSRLS` role. It has access only to payload-minimal routing indexes and re-enters work through the ordinary runtime role.
- Migration/owner credentials apply schema and grants and are not runtime identities.
- The provider-administration role is isolated from normal runtime access for provider credential lifecycle.

RLS isolates rows. It does not decide whether a principal has a product permission, and it must not be treated as the complete authorization engine.

## Audit

`security_audit_events` records a scoped event ID, event type, actor ID/type, target ID, correlation ID, timestamp, outcome, and flexible details. Runtime grants prohibit update and delete, making chronology append-only for the application role.

Authentication, break-glass use and reason, SCIM mutations, identity links, service-account lifecycle, session revocation, response workflows, restore authorization, and many domain mutations emit events. Audit actor kinds currently cover user, collector, system, and provider. Service accounts and break-glass sessions are not first-class actor kinds, and authorization decisions/denials are not emitted through one central decision receipt.

## Current inconsistencies and unclear boundaries

1. `iam_users` conflates identity, principal, membership, role assignment, and default scope.
2. One user can hold only one role even when responsibilities differ by environment.
3. OIDC login can rewrite product authority from a mapped group claim.
4. SCIM `roles` can directly assign `super_admin` or another product role; this exceeds the desired provisioning boundary.
5. OIDC first-link fallback uses email. Email is mutable and is not a safe authority key without an explicit linking policy.
6. Group source, provider ownership, external management, tombstone behavior, and role assignment are not modeled.
7. Group membership changes do not affect current authority and therefore do not update user `authz_version`.
8. Effective cross-environment reach is implicit in static environment configuration rather than explicit role assignments.
9. Page authorization is not uniformly enforced before direct server-side service calls.
10. Authorization returns only allow/deny HTTP behavior, not a typed decision, stable reason code, policy version, or decision receipt.
11. `hasPermission(user.role, ...)` is scattered across routes, pages, and a few services.
12. Service accounts are projected as a synthetic employee-shaped `SessionUser` after their separate authentication branch. Their explicit permissions remain enforced by `authorizeApi`, but the shape can confuse downstream code that expects a human.
13. Human role permissions are static source code while API service-account permissions are persisted JSON; there is no shared catalog authority.
14. `super_admin` is effectively an all-permissions role, so it cannot express tenant administration separately from platform administration.
15. Audit does not consistently identify the session, authentication assurance, permission decision, reason, or policy version.
16. Denied authorization attempts are not centrally auditable.
17. The current OIDC verifier has a documented dependency-maturity gap.
18. Current role labels blend product personas and authorization constructs.
19. Existing identity links correctly separate observed and authoritative identities, but automatic exact-user-name linking must never become an authorization input.
20. There is no coherent model for eligibility, time-bound role assignment, or privileged activation.

## Constraints carried into the target design

- Authentication never implies authorization.
- Existing permission checks remain effective until a proven replacement decision matches them.
- No observed endpoint identity may become a principal through telemetry or name matching.
- RLS and explicit repository scope remain mandatory.
- Domain response, approval, evidence, freshness, and provider-capability checks remain stricter than generic IAM.
- Break-glass stays isolated, short-lived, reason-bound, and auditable.
- SCIM provisioning and OIDC authentication may supply facts but may not directly invent product permissions.
- No current session or user may silently gain broader scope during migration.

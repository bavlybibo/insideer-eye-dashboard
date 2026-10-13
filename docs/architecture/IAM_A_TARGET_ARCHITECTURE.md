# IAM-A Target Identity and Access Architecture

Status: Proposed architecture for IAM-B implementation review
Evidence date: 2026-09-27
Security posture: deny by default, explicit authority, exact scope, domain policy preserved

## Decision summary

INSIDEER EYE should evolve the current single-row role model into a flat, scoped RBAC core with explicit principals, identities, memberships, groups, roles, permissions, and role assignments. Context-sensitive security operations remain under domain policy after RBAC and scope evaluation. PostgreSQL RLS remains an independent row-isolation boundary.

IAM-B should implement only active, scoped assignment persistence and a typed server-side decision interface. Role hierarchy, eligible activation, access reviews, SCIM redesign, administration UI, and full privileged identity management remain later work.

## Research record

Sources were checked on 2026-09-27. They are design references, not substitutes for repository evidence.

| Source | Principle | INSIDEER EYE interpretation | Decision and reason |
| --- | --- | --- | --- |
| [NIST RBAC model](https://www.nist.gov/publications/nist-model-role-based-access-control-towards-unified-standard) | Core RBAC separates user-role and permission-role relations; constrained and hierarchical RBAC are additional capabilities | Persist many-to-many role assignments and role-permission membership instead of one role column | Adopt core RBAC. Defer hierarchy because transitive privilege is unnecessary for current actions and raises review risk |
| [NIST RBAC FAQ](https://csrc.nist.gov/Projects/Role-Based-Access-Control/faqs) | Role assignment, role authorization, and transaction authorization are distinct; static and dynamic separation of duty are explicit constraints | A signed-in principal still needs an active membership, active scoped assignment, permission, and transaction policy | Adopt. Use SoD only for high-risk assignment, restore, and privileged approval paths |
| [NIST SP 800-162](https://csrc.nist.gov/pubs/sp/800/162/upd2/final) | ABAC evaluates subject, object, action, and environment facts against policy | Feed resource, authentication assurance, freshness, evidence, target state, and environment policy into domain authorization after RBAC | Adopt a bounded policy layer. Reject a generic attribute-only replacement for understandable roles and explicit assignment review |
| [NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) | No implicit trust based on location; access is resource-focused and continually evaluated | Evaluate current session, membership, assignment, scope, resource, and policy on every protected operation | Adopt. Do not cache permanent authority in browser state or trust network placement |
| [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html) | `iss` and `sub` together are the stable end-user identifier; ID tokens describe authentication and claims | Link an OIDC identity by configured provider, exact issuer, and subject. Preserve AMR, ACR, and authentication time as policy facts | Adopt identity and assurance semantics. Reject ID-token/group claims as direct permission grants |
| [OpenID Connect Discovery 1.0](https://openid.net/specs/openid-connect-discovery-1_0.html) | Provider metadata binds issuer and protocol endpoints | Keep exact issuer matching, host allowlists, and qualified discovery/JWKS handling per configured identity provider | Adopt. A discovered endpoint never chooses tenant, membership, or role |
| [SCIM RFC 7643](https://datatracker.ietf.org/doc/html/rfc7643) | SCIM models Users, Groups, external IDs, and membership; authorization semantics are service-provider defined | SCIM may own external identity profile, lifecycle, groups, and group membership | Adopt provisioning ownership. Reject SCIM `roles` as direct INSIDEER EYE authorization authority |
| [SCIM RFC 7644](https://datatracker.ietf.org/doc/html/rfc7644) | Provisioning operations require protocol-level validation, concurrency, and atomic PATCH behavior | Keep scoped SCIM clients, ETags, atomic changes, and audited deprovisioning; translate deactivation into membership suspension/revocation | Adopt. IAM-A adds no endpoints and IAM-B must not broaden the SCIM token boundary |
| [Microsoft Entra PIM overview](https://learn.microsoft.com/en-us/entra/id-governance/privileged-identity-management/pim-configure) | Privileged authority can be eligible, activated, time-bound, reason-bound, MFA-bound, and approval-bound | Reserve assignment and session fields for later activation receipts and expiry | Adopt as future compatibility only. Do not clone Entra or implement PIM in IAM-B |
| [Microsoft Entra PIM role settings](https://learn.microsoft.com/en-us/entra/id-governance/privileged-identity-management/pim-how-to-change-default-settings) | Activation duration, MFA, justification, approval, and assignment duration are separate policy controls | Model these as privileged-activation policy facts and receipts, not ordinary role fields | Adopt for IAM-E design. Reject permanent broad administrator authority as the default operating mode |

## Design invariants

1. Identity existence does not imply membership.
2. Membership does not imply a role.
3. Authentication does not imply authorization.
4. Every role assignment has an explicit target and scope.
5. UI capability projection never grants authority.
6. Application authorization and RLS must agree on the exact scope.
7. OIDC claims are inputs to trusted mapping policy, not product permissions.
8. SCIM owns provisioning facts, not product role definitions or permission semantics.
9. Break-glass is a separate principal kind with short-lived, reason-bound sessions.
10. Endpoint-observed people are not principals and cannot receive authority through name matching.
11. Session authority is refreshed or rejected when membership, group, role, assignment, or mapping authority changes.
12. Security response domain policy remains stricter than generic RBAC.
13. Service principals cannot use interactive-only operations or create browser sessions.
14. No wildcard permission or implicit administrator inheritance is permitted.
15. A principal cannot approve its own privileged assignment or activation.
16. Every authority mutation and privileged decision produces an auditable receipt without secrets.
17. Deletion does not erase historical actor or assignment attribution.
18. Deny wins when RBAC, scope, policy, resource validation, and RLS disagree.

## Target domain chain

```text
Identity proof
  -> Principal
  -> ACTIVE tenant membership
  -> allowed organization/environment membership scope
  -> direct and group role assignments
  -> role permissions
  -> requested scope containment
  -> contextual/domain policy
  -> resource validation
  -> exact RLS transaction scope
  -> domain operation
  -> decision and operation audit receipts
```

Every arrow is an explicit relation that can be reviewed, revoked, versioned, and audited.

## Principals

`Principal` is the stable actor that may receive authority or attribution. It is tenant-scoped to prevent cross-tenant identifier correlation and accidental shared authority.

| Kind | Purpose | Role assignment allowed | Interactive session |
| --- | --- | --- | --- |
| `USER` | Normal human enterprise actor | Yes | Yes |
| `SERVICE` | Non-interactive API or integration actor | Yes, restricted to service-compatible permissions | No |
| `BREAK_GLASS` | Emergency human actor isolated from normal identity | Emergency built-in role only | Yes, short-lived |
| `SYSTEM` | Scheduler or trusted internal worker attribution | No ordinary tenant role; fixed workload capability | No |

Agents, remediation providers, and connectors remain domain-specific workload identities in IAM-B. They may reference a `SERVICE` or `SYSTEM` principal for common audit attribution later, but their device/provider capability protocols must not be replaced by human RBAC.

An endpoint-observed user is explicitly not a principal kind.

## Identities

An identity is evidence by which a principal is authenticated or provisioned. A principal may have multiple identities, but each identity has one owner and one provider boundary.

Required fields include:

```text
identity_id
tenant_id
principal_id
identity_provider_id
kind: OIDC | SCIM_EXTERNAL | LOCAL_BREAK_GLASS | SERVICE_CREDENTIAL_REF
issuer
subject_or_external_id
email/profile attributes
ownership: EXTERNAL | LOCAL
state
created_at / updated_at
```

OIDC uniqueness is `(tenant_id, identity_provider_id, issuer, subject)`. Email is profile data, not a unique authority key. Email-based auto-link is prohibited at target cutover; an unmatched email creates a quarantined link candidate or requires explicit administrator proof.

Identity-provider configuration is a stable object, not merely a group of environment variables. IAM-B may seed one provider record from current configuration but should not implement multi-provider administration.

## Memberships and tenancy

A principal receives no tenant access until it has an active membership. IAM-B needs these states:

- `ACTIVE`: authorization may proceed.
- `SUSPENDED`: reversible denial; sessions are revoked immediately.
- `REVOKED`: terminal deprovisioned membership retained for history.

`PENDING` is not needed in IAM-B. Registration and access requests remain separate workflow objects until approved; they do not create authority-bearing memberships.

`membership_scopes` explicitly lists allowed organizations and environments. An environment entry must belong to an allowed organization and the same tenant. Removing a scope increments the membership authority revision and revokes affected sessions.

## Groups

Groups are assignment-management objects, not roles.

Required group properties:

```text
group_id
tenant_id
display_name
source: LOCAL | OIDC_CLAIM | SCIM
identity_provider_id
external_id
ownership: LOCAL | EXTERNAL
state: ACTIVE | DISABLED | TOMBSTONED
version / authority_revision
```

Rules:

- External ID is immutable within the provider and tenant.
- Externally owned membership cannot be edited through local administration.
- INSIDEER EYE owns role assignments attached to a group, even when the directory owns membership.
- Group deletion tombstones or disables the group. Effective role assignments stop immediately, but audit history remains.
- IAM-B supports direct user membership only. Nested groups are rejected to prevent unreviewed transitive escalation.
- OIDC claim mapping resolves only through an explicit trusted provider mapping. Unknown groups grant nothing.
- SCIM and OIDC updates increment affected principals' authority revisions.

## Roles

Roles are stable authorization objects with immutable machine keys and mutable display metadata.

```text
role_id
tenant_id nullable for built-ins
key
display_name
description
kind: BUILT_IN | CUSTOM
state: ACTIVE | RETIRED
privileged
version
```

IAM-B uses flat roles. No role inherits another role. Permissions from multiple active assignments are additive only after membership and scope validation. A contextual or domain policy denial always wins.

Role hierarchy is rejected for IAM-B because the current product has no proven requirement that outweighs transitive privilege risk. A future hierarchy would require a cycle-free partial order, transitive privilege preview, scope interaction rules, SoD conflict checks, and migration tests.

The existing `super_admin` role becomes `super_admin_legacy`, compatibility-only, with no new assignments. Tenant administration, security administration, and platform operation must not be recombined into a new mega-role.

## Permissions

Permissions are immutable action identifiers from the machine-readable catalog. Roles refer to permission IDs; application code never authorizes by display name.

Each catalog entry declares its domain, description, privileged classification, allowed scope types, audit requirement, and whether contextual/domain policy is mandatory. Wildcards and arbitrary direct user grants are prohibited in IAM-B.

Existing IDs remain stable during migration to avoid semantic privilege drift. Ambiguous legacy IDs may be replaced only through an explicit one-to-one or one-to-many compatibility mapping with parity tests.

## Scopes and role assignments

IAM-B implements only scope levels already enforceable by the application and RLS:

- `TENANT`
- `ORGANIZATION`
- `ENVIRONMENT`

Generic `RESOURCE` role-assignment scope is deferred. Resource identity and constraints remain domain-policy inputs until each resource family can enforce a canonical typed resource reference.

A role assignment contains:

```text
role_assignment_id
tenant_id
subject_type: PRINCIPAL | GROUP
subject_id
role_id
scope_type
scope_id
assignment_type: ACTIVE
created_at
created_by_principal_id
reason
starts_at
expires_at
version
```

`ELIGIBLE` is reserved for IAM-E and is invalid in IAM-B. `starts_at` and `expires_at` make active time-bound migration or emergency assignments possible without implementing activation.

Scope containment is explicit. Tenant scope contains organizations and environments in that tenant; organization scope contains its environments; environment scope contains only itself. New environments do not inherit a legacy user's authority merely because they share an organization unless the assignment is intentionally organization-scoped.

## RBAC and policy boundary

RBAC answers whether the principal may generally request an action. Scope answers where. Policy and resource validation answer whether it may execute now.

The authorization sequence is:

1. Verify session or workload credential and principal kind.
2. Verify active membership and allowed membership scope.
3. Load active, non-expired direct and group assignments.
4. Resolve role permissions without hierarchy or wildcard expansion.
5. Verify assignment scope contains the requested scope.
6. Evaluate authentication assurance and contextual obligations.
7. Load the resource inside the exact RLS scope and verify its scope and current state.
8. Invoke domain policy for response, approval, evidence, capability, freshness, version, and simulation rules.
9. Execute only on `ALLOW` and write decision plus operation receipts.

Generic IAM must never absorb PID/start-time matching, Agent capability, evidence, provider acknowledgement, response state-machine, non-simulated-state, or independent verification guarantees.

## Typed authorization decision

Conceptual server-only contract:

```ts
type AuthorizationRequest = {
  principalId: string;
  sessionId?: string;
  permissionId: PermissionId;
  scope: { type: "TENANT" | "ORGANIZATION" | "ENVIRONMENT"; id: string };
  resource?: { type: string; id: string };
  context?: {
    authenticationMethod?: string;
    authenticatedAt?: string;
    mfa?: boolean;
    policyFacts?: Record<string, unknown>;
  };
};

type AuthorizationDecision = {
  effect: "ALLOW" | "DENY";
  reasonCode:
    | "ALLOWED"
    | "AUTHENTICATION_REQUIRED"
    | "PRINCIPAL_INACTIVE"
    | "MEMBERSHIP_INACTIVE"
    | "ASSIGNMENT_MISSING"
    | "PERMISSION_MISSING"
    | "SCOPE_MISMATCH"
    | "ASSIGNMENT_EXPIRED"
    | "ASSURANCE_INSUFFICIENT"
    | "RESOURCE_SCOPE_MISMATCH"
    | "DOMAIN_POLICY_DENIED"
    | "AUTHORITY_STALE";
  decisionId: string;
  policyVersion: string;
  evaluatedAt: string;
  obligations: string[];
};
```

Client responses receive a safe reason category and correlation/decision ID. Assignment internals, policy facts, and sensitive resource details remain server-side.

## Sessions and authority freshness

Sessions store principal ID, membership ID, default scope, authentication assurance, absolute/idle expiry, and an authority revision. They never store a durable permission list or trust a client role claim.

The membership authority revision increments when any effective-authority input changes:

- membership state or scope;
- direct role assignment;
- group membership;
- group role assignment or state;
- role-permission relation;
- trusted external group mapping;
- principal state.

Each protected request compares the session revision with current authority. A mismatch revokes the session and requires reauthentication. Therefore a revoked role disappears no later than the next protected request. Future activation may rotate the session or add a separately expiring activation receipt, but IAM-B does not implement activation.

## Service accounts

Current service-account credential handling is retained: high-entropy secret shown once, digest persisted, maximum 90-day lifetime, rotation, revocation, owner, last-used timestamp, exact scope, and read-only permission allowlist.

IAM-B links each account to a `SERVICE` principal and converts its permission JSON into restricted scoped role assignments. Service-compatible permissions are catalog metadata. Interactive login, employee self-service, role administration, break-glass, remote-control UI, and human-only approval are always denied to `SERVICE` principals.

Credential material remains outside audit. A later vault integration may replace local digest verification with an external secret reference, but raw long-lived secrets must never be stored.

## Break glass

Break-glass identity is neither an ordinary enterprise identity nor a privileged-role activation.

IAM-A preserves current credential ownership: deployment secret configuration contains scrypt hashes; the database receives no raw password. Target architecture adds a distinct `BREAK_GLASS` principal and identity linkage without changing credential storage.

Rules:

- Explicit enablement and tenant/scope binding.
- No remember-me session.
- Reason required and included in audit.
- Short absolute and idle lifetime.
- Session and audit explicitly marked `BREAK_GLASS`.
- No OIDC or SCIM auto-linking.
- No conversion into a normal daily user.
- Rotation and recovery remain deployment-secret procedures until a later dedicated milestone.

The current configuration-derived role is migrated to an emergency built-in role with a reviewed fixed permission set. Break-glass must not automatically receive all future permissions.

## OIDC boundary

OIDC proves an authentication identity and assurance context. It does not grant product authority.

Target flow:

```text
configured provider + exact issuer + subject
  -> identity link
  -> principal
  -> active membership
  -> trusted external-group mapping
  -> local group membership
  -> INSIDEER EYE-owned scoped role assignment
```

Unknown subjects, ambiguous email candidates, unknown groups, conflicting mappings, and disabled memberships fail closed. Multi-provider schema compatibility is required, but IAM-B configures only the current provider. The maintained JOSE/OIDC library qualification recorded in `OIDC_MIGRATION.md` is an entry criterion before broadening OIDC-derived authority.

## SCIM-ready boundary

Existing SCIM endpoints remain unchanged in IAM-A. Target ownership is:

| Directory owns | INSIDEER EYE owns |
| --- | --- |
| External identity ID and profile | Principals and tenant membership acceptance |
| Active/deprovision state input | Product role definitions and permission catalog |
| External group identity | Group-to-role assignments |
| External group membership | Scope, policy, privileged activation, and audit semantics |

SCIM `roles` becomes non-authoritative. During migration it is translated only through an explicit compatibility mapping; after cutover it is read-only/ignored or rejected according to the published SCIM profile. Group and user deprovisioning suspends or revokes membership, invalidates authority, and preserves historical references.

## Future privileged access model

IAM-E may add:

```text
eligible assignment
  -> activation request
  -> reason / ticket
  -> MFA or authentication-assurance check
  -> optional independent approval
  -> time-bound activation receipt
  -> active scoped authority
  -> expiry or explicit deactivation
```

Activation and assignment are different records. A principal cannot approve its own request. Expiry changes effective authority immediately and invalidates stale sessions. Permanent active Security/Platform Administrator should be exceptional; break-glass remains separate.

## Administration boundaries

| Area | Tenant Identity Admin | Security Admin | Platform Admin |
| --- | --- | --- | --- |
| Users, membership, local groups | Manage within tenant | View only when required | No customer-content default |
| External group mappings | Manage with audit and SoD | Review security impact | Configure provider runtime only |
| Built-in/custom roles | Assign approved tenant roles; custom-role management requires separate permission | View and request changes | No implicit tenant grant |
| Detection/response policy | No | Manage according to security permissions | No implicit tenant grant |
| Sessions | Revoke tenant sessions | Revoke security sessions when authorized | Operate platform session infrastructure, not user authority |
| Audit | View authority audit, cannot alter it | View security audit | Operate retention/export infrastructure with separate permission |
| Tenant settings | Manage identity-related settings | Manage security policy only | No implicit tenant grant |
| Platform restore/runtime | No | No | Separate deployment-level control with dual authorization |

Platform administration is not safely expressible as an ordinary tenant role today because restore and runtime operations can affect deployment-global state. IAM-B keeps those permissions behind the existing compatibility path and separate SoD controls until a platform-scope resource model is proven.

## Separation of duties

IAM-B enforces these high-risk constraints:

1. A principal cannot create or approve its own privileged role assignment.
2. A principal cannot approve its own privileged activation in the future model.
3. Restore requester and approver remain different principals.
4. A role editor cannot make a custom role privileged and assign it to itself in one authority path.
5. Audit writers have append-only application access; audit readers cannot delete chronology.
6. External directory clients cannot define product roles or permissions.
7. Security-policy management and privileged-action approval are separate permissions, even if a small deployment assigns both to one reviewed principal.

SoD is not forced for ordinary read-only or low-risk operational assignments.

## Proposed database impact

| Entity | Classification | IAM-B treatment |
| --- | --- | --- |
| `principals` | NEW | Tenant-scoped actor, kind, state, authority revision |
| `identities` | NEW | Provider-bound authentication/provisioning identity linked to one principal |
| `identity_providers` | NEW | Seed current provider; no management UI |
| `memberships` | NEW | Explicit tenant membership and lifecycle |
| `membership_scopes` | NEW | Allowed organization/environment set |
| `roles` | NEW | Built-in and custom stable role objects |
| `permissions` | NEW or seeded contract projection | Immutable catalog IDs and metadata |
| `role_permissions` | NEW | Explicit many-to-many relation |
| `role_assignments` | NEW | Principal/group role at explicit scope |
| `iam_users` | EXTEND/COMPATIBILITY | Retain profile and legacy columns during dual-read; stop treating `role` as final authority after cutover |
| `iam_groups` | EXTEND EXISTING | Add source, provider, ownership, lifecycle, authority revision |
| `iam_group_memberships` | EXTEND EXISTING | Add ownership/provenance and authority-revision effects |
| `auth_sessions` | EXTEND EXISTING | Add principal, membership, authority revision, decision policy version |
| `api_service_accounts` | EXTEND EXISTING | Add principal linkage; preserve credential tables |
| `registration_requests` | REUSE EXISTING | Remains workflow only; no implicit membership |
| `security_audit_events` | EXTEND EXISTING | Add typed actor kind, session/auth context, decision/reason/receipt fields or versioned record shape |
| `access_requests` / `role_activations` | NOT REQUIRED IN IAM-B | Reserve concepts for IAM-E; do not create speculative tables |
| Agent/provider/connector identity tables | REUSE EXISTING | Keep domain capability semantics; optional principal attribution only |

All new tenant data tables require `ENABLE/FORCE RLS`, classification, runtime grants, and cross-tenant negative tests.

## RLS interaction

Application authorization decides who may request an operation. RLS decides which rows the runtime role can access after an exact scope is selected. Neither substitutes for the other.

The authorization service must derive scope from membership and assignment data, not copy tenant headers blindly. Repository calls receive the authorized exact scope. Resource IDs are then loaded inside that RLS transaction and checked against the same scope. A mismatch is denied and audited; code must not retry under a broader scope.

The scheduler remains a bounded routing exception. It cannot evaluate human permissions or read customer payloads with BYPASSRLS.

## Frontend authority projection

The server may return a versioned capability projection for the current principal and selected scope:

```text
principalId
scope
authorityRevision
capabilities[]
policyHints[] with safe explanation keys
expiresAt
```

React uses this projection to show, disable, or explain actions. It does not recompute role logic. Every API route and direct server-rendered service entry point still calls the server authorization interface.

## Product persona model

Personas describe work; roles describe authority. A deployment may map one persona to multiple roles or one role to multiple job titles.

| Persona | Purpose and default workspace | Common actions and required permissions | Expected scope | Privileged / response | Users / roles / policy | Audit / raw evidence | Tenant / platform |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Employee / End User | Personal security and support; `/profile` | Self-device/profile/support actions; `employee.portal` | Self within one tenant | No / no | No / no / no | Own records only / no | No / no |
| IT Support | Ticket and attended-support operations; `/support` | View/message/assign/note/resolve/escalate tickets; bounded remote support | Assigned environments or support queues | Yes for remote control / no security response | View linked users / no / no | Support audit / only support evidence | No / no |
| Endpoint Operator | Endpoint fleet operations; `/endpoint-control` | View/manage devices and Agents, enroll, command, remediation | Assigned environments/device groups through domain policy | Yes / endpoint response only | View users / no / endpoint policy only when separately assigned | Operational audit / endpoint evidence | No / no |
| SOC Analyst | Triage and investigation; `/alerts` or `/incidents` | View/manage incidents, hunt, investigate, request response, notes, evidence | Assigned SOC environments | Yes / can request and perform allowed response, not approve own request | View users / no / no | Yes / yes when assigned | No / no |
| Detection Engineer | Rule and hunt lifecycle; `/soc/detections` | Detection/hunt view and manage, backtest, export | Lab and selected production environments | Yes / no direct endpoint response by default | No / no / detection policy only | Detection audit / detection evidence | No / no |
| SOC Manager / Security Administrator | Security operations governance; `/soc` | Incident, detection, response approval, remediation approval, security policy | Tenant or selected organizations/environments | Yes / yes, with SoD and domain policy | View users / no identity-role administration / security policy yes | Yes / yes | Security settings only / no |
| Auditor / Read Only | Independent review; `/audit` | Read audit, security posture, incidents, policies, evidence; controlled export | Tenant/organization/environment under review | Privileged read / no | No / no / no | Yes / read-only evidence | No / no |
| Identity / Tenant Administrator | Membership and authority administration; future IAM workspace | Manage membership, groups, mappings, assignments, sessions, identity providers | Tenant or delegated organization | Yes / no operational response by default | Yes / yes with SoD / identity policy only | Authority audit / no raw security evidence by default | Yes / no |
| Platform Administrator | Runtime, backup, restore, database-role and deployment operations | Platform health and dual-controlled restore | Deployment resource, not inferred tenant scope | Highly privileged / no tenant response by default | No implicit tenant user or role access / platform policy only | Platform audit / no tenant evidence by default | No implicit tenant / yes |
| Service Account | Non-interactive bounded integration | Explicit cataloged service-compatible operations | Exact tenant/organization/environment | Depends on permission / no interactive response or approval | No / no / no | Own activity only / bounded export only | No / no |

## Persona to built-in-role recommendation

| Product persona | Proposed built-in role | Note |
| --- | --- | --- |
| Employee | `employee_self_service` | Self-service only |
| IT Support | `support_operator` | Remote-control permissions remain separately policy-gated |
| Endpoint Operator | `endpoint_operator` | No automatic security-policy or role administration |
| SOC Analyst | `soc_analyst` | Investigation and response request, not self-approval |
| Detection Engineer | `detection_engineer` | Detection/hunt lifecycle without general incident administration |
| SOC Manager / Security Administrator | `security_admin` | Security-domain authority, not identity or platform mega-admin |
| Auditor | `audit_reader` | Read-only plus separately controlled export |
| Identity / Tenant Administrator | `tenant_identity_admin` | Membership and assignment administration with SoD |
| Platform Administrator | Deferred deployment-level role | Not created as a tenant role until platform scope is enforceable |
| Service Account | Restricted custom/built-in service role | Principal kind restrictions always intersect the role |

## Adversarial design review

| Attempt | Required blocking control |
| --- | --- |
| SOC Analyst edits own assignment into Security Admin | Assignment API requires tenant identity permission, rejects self privileged assignment, and records decision/audit receipt |
| Tenant Admin supplies another tenant's resource ID | Membership and assignment scope check occurs before exact-scope RLS load; cross-tenant row remains invisible |
| OIDC user forges an administrator claim | Verified claim maps only through configured provider mapping to a local group; unknown or conflicting claims grant nothing |
| Removed external group member retains a session | Group change increments authority revision; next protected request revokes stale session |
| Service principal calls an interactive endpoint | Principal-kind compatibility check denies before role permission evaluation |
| Endpoint-observed name matches an IAM user | Link affects display correlation only; it cannot create principal, membership, assignment, or session |
| Break-glass becomes a normal persistent session | Principal kind, no-remember rule, short lifetime, reason, and isolated identity prevent conversion |
| Role hierarchy creates hidden transitive admin | IAM-B has no hierarchy; role-permission membership is directly reviewable |
| RLS and authorization choose different environments | One derived authorized scope is passed to the repository; mismatch denies and emits a receipt |
| SCIM client writes `roles: super_admin` | SCIM role attribute is non-authoritative after compatibility migration; product assignment API remains separate |

## Recommended milestone sequence

The proposed IAM-A through IAM-E sequence is sound with two refinements:

1. IAM-B must include route/server-service authorization parity and OIDC authority-mapping safety, not only tables.
2. IAM-D should be split into OIDC mapping hardening before SCIM lifecycle expansion if the maintained OIDC verifier dependency is still unresolved.

Recommended sequence:

- IAM-A: architecture, catalog, threat model, migration design.
- IAM-B: additive principal/membership/RBAC persistence, decision API, shadow evaluation, route parity, RLS tests.
- IAM-C: tenant administration for users, groups, roles, assignments, and sessions.
- IAM-D1: OIDC provider objects, safe subject linking, trusted group mapping.
- IAM-D2: SCIM ownership/deprovision profile and provisioning administration.
- IAM-E: eligible access, privileged activation, access reviews, and extended service-account governance.

## IAM-B acceptance boundary

IAM-B is ready for implementation only if it can prove:

1. Legacy and new authorization decisions match for every existing role/permission/scope fixture before enforcement.
2. No current principal gains a tenant, organization, environment, or permission during backfill.
3. Every protected API and direct server-rendered data path uses the coherent decision interface.
4. Role, group, membership, and assignment changes invalidate authority on the next protected request.
5. New tables are FORCE-RLS protected and cross-tenant negative tests pass through the runtime role.
6. OIDC and SCIM cannot directly create unrestricted product authority.
7. Agent, DetectionEvidenceV1, response policy, provider, and scheduler semantics remain unchanged.

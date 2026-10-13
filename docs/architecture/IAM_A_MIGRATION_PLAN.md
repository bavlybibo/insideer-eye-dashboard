# IAM-A Migration Plan

Status: Additive plan for IAM-B; no migration executed by IAM-A
Primary rule: no principal may silently gain or lose effective authority
Evidence date: 2026-09-27

## Migration posture

The migration is expand, backfill, shadow, cut over, and only later contract. Existing columns and checks remain authoritative until parity is proven. No destructive migration belongs in IAM-B.

```text
legacy role decision
  + additive target model
  + shadow comparison
  -> reviewed parity
  -> controlled session rotation
  -> target enforcement
  -> compatibility retention
```

Any unexplained `legacy DENY / target ALLOW` difference stops the migration. A target denial also stops cutover until it is either corrected or approved as an intentional breaking change with an explicit user migration.

## Phase 0: freeze and inventory

1. Treat `contracts/iam-permission-catalog-v1.json` as the current permission inventory.
2. Snapshot every `iam_users` row, role, active state, scope, source, and `authz_version`.
3. Snapshot configured control-plane environments reachable through `resolveAuthorizedScope`.
4. Snapshot OIDC role mappings, SCIM clients, groups, group membership, service accounts, break-glass configuration identifiers, and active sessions without recording secrets.
5. Produce a decision fixture for each current role across all 96 permissions and every currently reachable environment.
6. Close direct server-rendered route authorization gaps before dynamic assignments can broaden page behavior.

Rollback: no state change has occurred.

## Phase 1: additive schema

Create new FORCE-RLS protected tables for principals, identities, identity providers, memberships, membership scopes, roles, permissions, role permissions, and role assignments. Extend existing groups, sessions, service accounts, and audit records with nullable target-model references.

Requirements:

- Runtime role remains `NOSUPERUSER/NOBYPASSRLS`.
- Scheduler receives no new IAM-table privileges.
- Owner/migration credentials remain deployment-only.
- Every new table is classified by tenant/organization/environment scope.
- Foreign keys preserve historical records; no cascade may erase audit attribution.
- Seed operations are idempotent and versioned.

Rollback: stop writing target tables and disable shadow evaluation. Legacy tables are untouched.

## Phase 2: seed catalog and built-in roles

1. Seed exactly the catalog IDs and metadata.
2. Seed target built-in roles with explicit permission rows.
3. Seed `super_admin_legacy` with exact current `super_admin` permissions except `employee.portal`.
4. Record catalog and role-definition hashes.
5. Reject wildcard, prefix, duplicate, or unknown permission IDs.

No current user is assigned a target role in this phase.

Rollback: delete only unreferenced seeded version rows inside the migration transaction or leave them inactive; legacy decisions remain authoritative.

## Phase 3: principal and identity backfill

For each `iam_users` row:

| Current source | Target principal | Target identity |
| --- | --- | --- |
| `oidc` | `USER` | OIDC identity keyed by tenant/provider/issuer/subject |
| `scim` | `USER` | SCIM external identity keyed by tenant/provider/external ID |
| `local_break_glass` | `BREAK_GLASS` | Local break-glass identity referencing configured credential identity, never raw credential |
| `admin` | `USER` | Local administrative/provisioned identity marked for ownership review |

Rules:

- Preserve the existing `iam_users.id` as a compatibility reference, not necessarily the new principal ID.
- Do not merge two users by email.
- Missing or duplicate issuer/subject/external ID enters a blocked review queue; do not guess.
- A person present in two tenants receives separate tenant-scoped principals.
- Endpoint identity links continue to reference the compatibility IAM user and do not create principals.

Rollback: target references are nullable and legacy user IDs remain unchanged.

## Phase 4: membership and scope backfill

For each active user create one `ACTIVE` tenant membership. For each inactive user create `SUSPENDED`; do not infer `REVOKED` without lifecycle evidence.

Current effective scope is not simply `iam_users.environment_id`. `resolveAuthorizedScope` permits every configured environment in the same tenant and organization. Therefore:

1. Enumerate the exact current reachable environment IDs at migration time.
2. Create explicit membership-scope rows for the current organization and each reachable environment.
3. Do not create tenant-wide or organization-wide future-environment access merely for convenience.
4. If registry evidence and user scope disagree, block that user rather than broaden it.

This preserves the current set while preventing automatically inherited access to environments created after migration.

Rollback: target membership is ignored while legacy scope resolution remains authoritative.

## Phase 5: legacy role translation

Translate one legacy role into one or more target assignments for every explicitly reachable environment.

| Legacy role | Initial compatibility assignment | Review destination |
| --- | --- | --- |
| `employee` | `employee_self_service` | Keep if self-service only |
| `it_operator` | `it_operator_legacy` exact-permission compatibility role | Split into support and/or endpoint roles after owner review |
| `soc_analyst` | `soc_analyst_legacy` exact-permission compatibility role | Split into analyst, detection engineer, and optional audit/export assignments |
| `it_admin` | `it_admin_legacy` exact-permission compatibility role | Split into endpoint, support, security, and tenant identity roles |
| `super_admin` | `super_admin_legacy` exact-permission compatibility role | Replace through explicit security, tenant identity, audit/export, and platform-control review |

Compatibility roles exactly reproduce current arrays; they do not inherit target role bundles. No new principal may receive a legacy role.

Rollback: target assignments can be disabled while `iam_users.role` remains authoritative.

## Phase 6: groups and external ownership

1. Add source, identity provider, external ID, ownership, state, and authority revision to existing groups.
2. Mark current SCIM-created groups external when source evidence proves it; otherwise require review.
3. Preserve membership exactly.
4. Create no group role assignment from display name alone.
5. Translate OIDC `ROLE_MAP_JSON` entries into explicit provider-group mapping candidates and reviewed local group role assignments.
6. Reject unknown, conflicting, nested, or cross-tenant group data.

During this phase OIDC uses `ROLE_SYNC_MODE=preserve` for existing users. Direct claim-to-role synchronization must not continue while target group authority is shadowed, because it would move both authorities simultaneously.

Rollback: disable mapping candidates and group assignments; restore prior OIDC preserve/login configuration only after legacy role remains authoritative.

## Phase 7: session extension and freshness

Extend sessions with principal ID, membership ID, and target authority revision. Backfill only where the mapping is unique and exact.

During shadow mode:

- Existing `authz_version` remains the enforcement value.
- Target authority revision is evaluated and compared but never grants access.
- Any authority mutation updates both revisions or fails the whole transaction.
- Sessions without an exact target mapping continue only under legacy checks and are reported as migration blockers.

At enforcement cutover, perform a controlled session rotation:

1. Revoke all remaining legacy-only sessions with a migration reason.
2. Require normal users to authenticate again.
3. Require break-glass to authenticate through its existing emergency flow.
4. Never translate client-cached permissions or role names into target authority.

This is an explicit maintenance event, not a silent loss or gain of access.

## Phase 8: shadow authorization

The new `authorize` service evaluates every protected operation but does not control the response. It records only redacted comparison telemetry:

```text
legacy effect
target effect
permission
scope hash
principal kind
reason category
policy version
```

It must not record raw tokens, claims, resource contents, or secrets.

Cutover gates:

- 100% fixture parity for each existing role and permission.
- 100% parity for current active principals across configured environments.
- Zero unexplained target allows.
- Zero API or server-rendered data paths without an authorization decision.
- Cross-tenant RLS tests green.
- Session invalidation and group-mapping tests green.

Rollback: stop shadow invocation; legacy path remains enforcement.

## Phase 9: enforcement cutover

1. Switch API and direct server-rendered entry points to target authorization.
2. Keep legacy evaluation as deny-only defense for one compatibility window: target `ALLOW` plus legacy `DENY` denies and raises an alert until parity confidence is complete.
3. Pass one authorized exact scope into repository/domain services.
4. Preserve all domain response, evidence, freshness, approval, and provider checks.
5. Rotate sessions as described above.
6. Mark `iam_users.role` read-only compatibility data.

Rollback procedure:

1. Disable target enforcement through an operator-controlled deployment flag.
2. Revoke sessions issued under target-only authority.
3. Restore legacy enforcement using unchanged role/scope columns.
4. Preserve target and decision audit records for diagnosis.
5. Never backfill target changes into broader legacy roles.

## OIDC migration

Current state supports one or more configuration-keyed connections but stores provider facts on the user row. Target migration:

1. Seed identity-provider records from validated configuration.
2. Bind issuer, discovery metadata policy, client identifier reference, and allowed algorithms to the provider.
3. Move `(issuer, subject)` into identities.
4. Disable email auto-link for new subjects; create explicit review candidates.
5. Convert group-role mappings into provider-group mappings plus INSIDEER EYE-owned role assignments.
6. Preserve existing role through compatibility assignment until shadow parity passes.
7. Complete and qualify the maintained JOSE/OIDC dependency before increasing claim-derived authority.

No multi-IdP administration UI is part of IAM-B.

## SCIM migration

Existing endpoints remain available during compatibility mode.

1. SCIM continues to manage identity profile, `active`, groups, and membership.
2. Current SCIM `roles` input is translated only to an exact legacy compatibility role while legacy authority is active.
3. Emit deprecation telemetry when SCIM clients send `roles`.
4. After target group/assignment cutover, SCIM `roles` becomes ignored/read-only or rejected according to the published provider profile.
5. `active:false` suspends membership and revokes sessions.
6. Delete preserves tombstoned principal/history and removes effective authority.
7. Externally owned membership cannot be edited locally.

IAM-B adds no new SCIM endpoint. Protocol-profile changes belong to IAM-D2 after compatibility testing with actual providers.

## Break-glass migration

- Keep credential hashes in deployment secret configuration.
- Create a distinct `BREAK_GLASS` principal and local identity reference for each configured account.
- Translate the configured role to an exact emergency compatibility role, not to `super_admin_legacy` automatically if the permission set differs.
- Preserve required reason, short lifetime, no remember-me, and audit markers.
- Prohibit OIDC/SCIM linking and normal group membership.
- Test that disabling configuration or principal state revokes active emergency sessions.

No password reset or credential-management UI is added.

## Service-account migration

- Create one `SERVICE` principal per existing account.
- Preserve owner, state, scope, secret digest, expiry, rotation chain, and last-use data.
- Translate each permission JSON element into a restricted service role/assignment only if catalog metadata permits the principal kind.
- Reject any unknown, human-only, interactive, approval, or mutating permission.
- Keep old and new credential lookups bound to the same account during shadow mode.
- Never emit the stored digest or one-time token in audit or migration output.

## RLS compatibility

All target tables use FORCE RLS. Bootstrap identity/session lookups need narrow exact-key policies analogous to current session/OIDC/service-account policies; after bootstrap, every write occurs under the resolved target scope.

Target authorization data is not placed entirely in RLS. PostgreSQL isolates tenant rows while application code resolves principal, assignment, permission, and policy. The scheduler receives no cross-tenant IAM content access.

## Audit migration

Existing audit rows remain immutable. New versioned records add:

- principal ID and kind;
- session or credential ID reference, never the secret;
- permission and scope;
- decision ID, effect, and safe reason code;
- authentication method/assurance summary;
- authority and policy version;
- request/operation receipt ID;
- supplied reason where required.

Old actor IDs remain resolvable through compatibility references. No migration rewrites historical events.

## Rollout and rollback gates

| Gate | Required evidence |
| --- | --- |
| Schema | Migration/rollback rehearsal, FORCE-RLS inventory, runtime-role privilege check |
| Backfill | Row counts, uniqueness, unresolved-link report, no email merges |
| Permissions | 96-ID catalog parity, role hashes, no wildcard/unknown ID |
| Scope | Exact current environment-set comparison for every principal |
| Sessions | Authority mutation invalidates next request; controlled reauthentication rehearsal |
| OIDC | Issuer/subject/email/group adversarial fixtures and maintained-verifier qualification |
| SCIM | Active/deprovision/group ownership/role-injection/concurrency fixtures |
| Routes | Every API and direct server data path has a server decision |
| RLS | Cross-tenant/org/environment negative matrix through `insideer_runtime` |
| Domain policy | Response, Agent, DetectionEvidenceV1, provider, and support semantics unchanged |
| Audit | Decision and mutation receipt completeness; append-only and redaction checks |

## Explicit non-goals

- No destructive removal of `iam_users.role` in IAM-B.
- No role editor, group UI, account UI, access-review UI, or session UI redesign.
- No role hierarchy.
- No generic resource-scope assignments.
- No PIM/JIT activation engine.
- No new SCIM endpoint or API-key framework.
- No password ownership for enterprise OIDC identities.
- No Agent, DetectionEvidenceV1, or response-policy redesign.

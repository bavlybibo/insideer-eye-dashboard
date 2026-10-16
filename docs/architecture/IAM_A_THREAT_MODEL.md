# IAM-A Threat Model

Status: Required security design for IAM-B
Method: Actor, trust-boundary, authorization, scope, persistence, and audit analysis
Evidence date: 2026-09-27

## Assets

- Tenant, organization, and environment isolation.
- Human and workload principal identity.
- Membership, group, role, permission, and assignment integrity.
- Session tokens and authentication-assurance metadata.
- Detection, incident, evidence, endpoint, support, and audit data.
- Security response and privileged platform actions.
- Break-glass and service-account credentials.
- Append-only authority and operation chronology.

## Trust boundaries

1. Browser/client to Next.js route or server action.
2. OIDC Provider to callback and identity-link policy.
3. SCIM provisioning client to tenant-scoped provisioning routes.
4. Service-account client to API authentication.
5. Agent/provider/connector to their domain authentication surfaces.
6. Application authorization to domain policy.
7. Application runtime to PostgreSQL FORCE-RLS tables.
8. Routing-only scheduler to scoped runtime worker.
9. Tenant administration to platform administration.
10. Endpoint observations to authoritative IAM identity.

## Threat analysis

| Threat | ATTACK | BOUNDARY | CONTROL | FAILURE MODE | TEST REQUIREMENT |
| --- | --- | --- | --- | --- | --- |
| Privilege escalation | Principal assigns itself `security_admin` or adds a permission to its own role | Administration API to role/assignment persistence | Separate `roles.manage` and `assignments.manage`; reject self privileged assignment; independent approver for privileged changes; append-only receipt | Self-assignment or same-transaction role edit and assignment produces immediate admin | Negative integration test for direct, group, and custom-role self-escalation |
| IDOR across scopes | Authorized user submits a valid resource ID from another environment | Request input to resource load | Derive authorized scope first; load resource inside exact RLS transaction; verify resource scope; never retry broadly | Resource lookup occurs before scope or under owner/BYPASSRLS role | Cross-environment and cross-organization ID tests must return indistinguishable not-found/denied results |
| Tenant breakout | Principal changes tenant header, hostname, body field, or assignment ID | Client to tenant resolution and authorization | Hostname-bound tenant context; server-derived membership; tenant immutable in request decision; FORCE RLS | Caller-controlled tenant value reaches repository scope | Cross-tenant matrix through pages, APIs, direct services, and assignment admin using runtime DB role |
| Forged role claims | Attacker supplies OIDC group/role claim matching administrator text | OIDC claims to local authority mapping | Verify token; exact issuer/provider; explicit external-group mapping; unknown/conflicting claims grant nothing; no direct role claim authority | Claim value is cast to local role or fallback defaults privileged | OIDC fixtures for unknown, duplicate, conflicting, wrong issuer, wrong audience, and forged groups |
| Stale session authority | Removed role or scope remains usable in an active session | Session cache to authority store | Per-request authority revision comparison; mutation increments revision; stale session revoked | Permissions copied into cookie/client or revision misses group/mapping changes | Revoke each authority input and assert the next protected request is denied |
| Removed user retains access | SCIM deactivates or admin suspends membership while sessions remain active | Provisioning to membership/session | Membership state update and session revocation in one transaction or fail-closed sequence; revision mismatch backup | Profile is disabled but membership/session remains active | SCIM `active:false`, membership suspension, and deletion race tests |
| External group drift | IdP/SCIM membership changes are delayed, missed, or overwritten locally | Directory ownership to local group state | Source ownership, sync watermark, last-success/freshness, immutable external membership, fail-closed policy for stale privileged mappings | Old privileged membership remains indefinitely or local edit is overwritten silently | Stale-sync threshold, out-of-order event, replay, and local-edit rejection tests |
| Group nesting escalation | External nested group introduces unreviewed transitive member | SCIM/OIDC groups to effective assignment | IAM-B rejects nested groups and indirect membership for authority | Recursive resolution grants hidden privilege or loops | SCIM Group member of type Group and OIDC nested claim fixtures must grant nothing |
| Role hierarchy escalation | Senior role inherits new privileged permission unexpectedly | Role graph to effective permissions | No hierarchy in IAM-B; future graph must be acyclic and preview transitive closure | Innocent role edit expands many principals transitively | Architecture assertion that IAM-B role schema has no parent/inheritance relation |
| Confused deputy | Authorized service performs an action on caller-selected scope/resource beyond caller authority | Route authorization to domain service | Pass decision-bound principal, scope, permission, and resource; service revalidates resource; no ambient superuser client | Service accepts raw scope/user object and executes under broader authority | Call domain service through mismatched decision fixture and assert denial/no write |
| Service-account abuse | Stolen or overbroad token calls interactive, mutating, or human-approval endpoints | Bearer auth to API authorization | `SERVICE` principal-kind restrictions; service-compatible catalog metadata; exact scope; expiry, rotation, revocation; no browser session | Service account is projected as human and inherits human role behavior | Matrix every service permission against interactive/mutation routes; revoked/expired token tests |
| Break-glass abuse | Emergency account becomes routine permanent administrator | Local auth to session and assignment | Separate principal kind; explicit enablement; reason; short non-remembered session; fixed reviewed emergency role; dedicated audit alerts | Break-glass account links to OIDC/SCIM, receives ordinary membership, or persists beyond limit | Login reason, lifetime, remember-me rejection, auto-link rejection, and expiry tests |
| Self-approval | Requester approves its own restore, role assignment, or privileged activation | Workflow state transition | Actor inequality, separate permissions, optimistic version, append-only history | Same actor can request and approve using two endpoints/sessions | Same-principal and alias-identity approval tests; existing restore SoD regression |
| Session theft | Attacker reuses an opaque session cookie | Browser to session store | Secure HTTP-only cookie, digest-only storage, idle/absolute expiry, rotation on step-up, revocation, assurance checks | Token copied to another client remains indefinitely usable | Revocation, idle expiry, absolute expiry, rotation, and old-token replay tests |
| UI-only enforcement | Hidden button or navigation is the only permission check | React projection to API/service | Every API and direct server data path authorizes server-side; UI projection is advisory | Direct request or server component bypass returns protected data | Static route audit plus runtime direct-request tests for every workspace permission |
| RLS/authorization disagreement | Application allows scope A but repository executes scope B | Authorization service to repository | One typed authorized scope; transaction-local RLS; resource scope assertion; deny on mismatch | Header/default scope diverges from RLS settings | Instrumented integration test asserts decision scope equals all three DB settings |
| RLS bypass role misuse | Scheduler, owner, migration, or provider-admin connection reads customer content | Deployment credential boundary | Distinct URLs/roles; runtime NOBYPASSRLS; scheduler table allowlist; startup posture checks | Application accidentally uses owner/BYPASSRLS URL | Role-parity tests, table privilege inventory, and startup refusal for wrong role |
| Audit tampering | Privileged user updates/deletes authority history or omits failed decisions | Application runtime to audit store | Append-only grants; FORCE RLS; decision receipts; failure-path audit; external export/retention controls | Mutation succeeds without receipt or attacker edits chronology | SQL update/delete denial, missing-receipt fault injection, idempotency, and correlation tests |
| Deleted identity/orphan assignment | Identity or group deletion cascades away evidence or leaves active authority | Lifecycle mutation to foreign keys | Tombstone principals/groups; assignments disabled, not anonymously orphaned; restrictive FKs; historical IDs retained | Hard delete removes attribution or dangling assignment still evaluates | Deletion tests verify no effective permission and complete historical audit references |
| SCIM deprovision race | Concurrent login/refresh succeeds while SCIM removes the user | OIDC/session path to provisioning transaction | Membership state and authority revision checked at session creation and every request; serializable/locked mutation boundary | New session is issued after deprovision based on stale user row | Coordinated race test between OIDC completion/session creation and SCIM suspension |
| OIDC issuer/subject collision | Same subject from another issuer/provider or tenant links to the wrong principal | Token claims to identity lookup | Key by tenant, configured provider, exact issuer, and subject; exact issuer match; no email authority fallback | Global subject/email uniqueness aliases separate identities | Multi-issuer, same-subject, same-email, and cross-tenant fixtures |
| OIDC email takeover | Attacker controls a recycled/renamed email matching a privileged user | OIDC first login to identity linking | Remove automatic email authority linking; create review candidate; require explicit proof and audit | Email match binds new subject to existing principal | Existing-email/new-subject fixture must not create session or mutate principal |
| OIDC mapping ambiguity | Identity matches multiple configured external groups/roles | Claim mapping to group membership | Multiple groups may map to multiple additive roles only through explicit local assignments; mapping conflicts/SoD fail closed | Mapping order chooses the most privileged role | Permutation and conflicting-mapping tests produce deterministic deny/review |
| SCIM role injection | Provisioning client sends `roles: super_admin` | SCIM schema to product role | SCIM roles non-authoritative; explicit compatibility map cannot create unrestricted/custom authority | SCIM parser casts role string into `UserRole` | POST/PUT/PATCH role injection tests verify no role assignment created |
| Directory ownership conflict | Local admin edits externally managed user/group membership and sync later disagrees | Local administration to external source | Field- and relation-level ownership; reject local external-membership edits; explicit unlink/takeover workflow later | Last writer wins silently | Local mutation against SCIM/OIDC-owned membership returns conflict and audit receipt |
| Authority cache poisoning | Client modifies cached capability list or stale server cache outlives revision | Frontend/cache to decision point | Server decision ignores client capabilities; cache key includes principal, scope, authority revision, policy version; bounded TTL | Client-supplied permission or stale cache grants action | Tampered projection and revision-change cache tests |
| Permission wildcard expansion | Role contains `*`, `admin.*`, prefix match, or unknown future permission | Role editor to evaluator | Catalog FK, exact ID matching, no wildcard grammar, unknown IDs rejected | Newly added permission is silently inherited | Contract test rejects wildcard/prefix/unknown permissions and proves exact matching |
| Scope widening on migration | One legacy environment role becomes tenant-global | Backfill to role assignment | Enumerate exact currently reachable environment set; shadow parity; no organization/tenant assignment unless proven intentional | Migration grants future or unrelated environments | Before/after decision matrix for every principal and configured environment |
| Platform/tenant admin confusion | Tenant admin invokes deployment-global restore/runtime action | Tenant role to platform operation | Platform operations use separate resource/control plane and dual authorization; no tenant mega-role | Tenant-scoped role is treated as platform-wide administrator | Tenant admin negative tests for restore, DB, provider-admin, and scheduler operations |
| Policy bypass by RBAC allow | Principal with `actions.execute` bypasses response state/evidence/capability checks | IAM decision to response domain | IAM allow means request may proceed to domain policy; domain denial wins and is audited | Route executes immediately after permission check | Invalid PID/start time, stale target, missing evidence, unapproved, simulated, and unsupported-capability tests |
| Authentication downgrade | Privileged action accepts local/non-MFA session when OIDC step-up is required | Session assurance to policy | Permission catalog marks policy requirement; domain policy validates method, MFA, verified auth time, purpose, and freshness | Role alone satisfies sensitive operation | Assurance matrix for OIDC MFA, stale auth time, wrong purpose, local, and break-glass sessions |
| Workload-to-human confusion | Agent/provider/service credential reaches human-only authorization path | Domain authenticator to common principal projection | Principal kind and authenticator are bound; workload capabilities do not become human roles | Synthetic `SessionUser` passes `hasPermission` or approval checks | Cross-authenticator tests for service, Agent, provider, connector, and scheduler credentials |
| Secret disclosure | Audit or API response records session, SCIM, service, OIDC, or break-glass secret | Credential handling to logs/audit/UI | Hash/reference only; one-time service secret response; structured audit allowlist; redaction | Raw bearer/password/token appears in record or exception | Secret canary scans across logs, audit rows, API errors, diagnostics, and exports |
| Availability-driven fail-open | IAM DB, provider, mapping, or revision lookup fails and cached authority is accepted | Dependency failure to decision | Protected operation denies on unreadable authority; health reports degraded state separately | Exception falls back to role in cookie/client | Database/provider/mapping failure injection must return deny and no domain write |

## Required IAM-B security tests

IAM-B cannot be accepted on static documentation alone. At minimum it requires:

1. Decision-engine unit tests for every reason code and principal kind.
2. Legacy-to-target parity fixtures for all current roles, 96 permissions, and configured environments.
3. Cross-tenant, cross-organization, and cross-environment integration tests through the NOBYPASSRLS runtime role.
4. Session invalidation tests for every authority-changing relation.
5. OIDC issuer/subject/email/group adversarial fixtures.
6. SCIM lifecycle, ownership, concurrency, and role-injection tests.
7. Service-account permission and principal-kind matrices.
8. Direct server-rendered route and API authorization coverage.
9. SoD tests for self-assignment, self-approval, restore, and privileged workflow aliases.
10. Audit completeness, append-only, redaction, idempotency, and decision-correlation tests.
11. Domain response regression proving RBAC cannot bypass policy/evidence/freshness/capability controls.
12. Migration shadow-evaluation telemetry proving no unexplained allow/deny differences before cutover.

## Residual risks after IAM-A

- The current OIDC verifier remains behind a documented legacy boundary until a maintained dependency is installed and qualified.
- Current direct-role OIDC and SCIM behavior remains active because IAM-A intentionally changes no runtime semantics.
- Existing server-rendered route inconsistencies remain current-state defects to close in IAM-B before dynamic assignments are enforced.
- Deployment-global platform scope is not yet a tenant IAM scope; platform administration remains deliberately separate.

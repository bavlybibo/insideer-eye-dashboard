# IAM-C Qualification

Status: **PASS**  
Qualified: 2026-10-02 (Africa/Cairo)  
Package: `insideer-eye@0.63.3-r13.5-product-language-states`  
Runtime: Node.js `v22.16.0`, npm `10.9.2`

## Objective

IAM-C adds the enterprise Identity and Access Administration experience on top of the qualified IAM-B identity, authorization, session, provider, and service-account contracts. The work is dashboard-only. It does not alter Agent code, DetectionEvidenceV1, H13 evidence, backend authorization semantics, permission identifiers, or role composition.

The authoritative administration surface is `/admin/identity-access`. `/team` and `/users` remain separate endpoint-observed operational surfaces and are not presented as authoritative IAM administration.

## Qualified Surface

The protected catch-all route `src/app/(platform)/admin/identity-access/[[...view]]/page.tsx` requires `access.view`. The canonical workspace registry exposes the route only to sessions with the effective capability.

Browser-reviewed routes:

| Route | Accepted behavior |
| --- | --- |
| `/admin/identity-access` | Authoritative metrics, mode truth, boundaries, and operational pivots |
| `/admin/identity-access/users` | Principal directory with provider, state, scope, and effective-role context |
| `/admin/identity-access/users/:principalId` | Principal authority detail and provenance |
| `/admin/identity-access/groups` | Local and external group ownership boundaries |
| `/admin/identity-access/groups/:groupId` | Group detail and membership authority |
| `/admin/identity-access/roles` | Exact roles, permissions, and assignability state |
| `/admin/identity-access/roles/:roleId` | Role composition and privileged permission detail |
| `/admin/identity-access/assignments` | Assignment ledger and server-computed proposed-impact review |
| `/admin/identity-access/sessions` | Session authority revision, freshness, and governed revocation entry point |
| `/admin/identity-access/identity-providers` | Provider inventory, ownership, and diagnostics |
| `/admin/identity-access/identity-providers/:providerKey` | Provider-specific lifecycle and provenance detail |
| `/admin/identity-access/service-accounts` | Existing governed service-account lifecycle surface |
| `/admin/identity-access/audit` | Redacted authorization and authority-mutation history |

## Trust And Ownership Model

- Authoritative identity records come from IAM-B persistence through `src/repositories/iam-admin.repository.ts`.
- The service layer assembles snapshots and external projections without selecting password, token-hash, or secret-hash columns.
- Provider issuer and subject remain part of the authority key; an email address is not an authorization grant.
- External-directory group membership is explicitly read only in INSIDEER EYE.
- Break-glass principals are isolated from the normal principal directory and role-assignment workflow.
- Legacy compatibility roles remain visible for migration evidence but are not assignable.
- Permission identifiers remain exact; wildcard permissions are rejected.
- Optimistic assignment versions remain visible in the authority ledger.

## Authorization Modes

| Mode | Administration behavior | Enforcement statement |
| --- | --- | --- |
| `LEGACY` | Target model is observational; assignment preview is blocked | Legacy authorization is enforcing |
| `SHADOW` | Target decisions are compared; assignment preview is blocked | Legacy authorization remains enforcing |
| `TARGET` | Effective target authority controls navigation and APIs | Target authorization enforces with legacy denial retained as a compatibility veto |

The default remains `LEGACY`. IAM-C does not perform or imply a mode cutover.

The live TARGET boundary probe passed all four combinations:

| Legacy | Target | Result |
| --- | --- | --- |
| Allow | Allow | Allow |
| Allow | Deny | Deny |
| Deny | Allow | Deny (compatibility veto) |
| Deny | Deny | Deny |

Active parity qualification covered 8 principals, 2,304 permission checks, and 24 scopes with zero differences.

## Mutation Truth

The assignment review endpoint is `POST /api/admin/identity-access/assignments/preview`. It requires `access.manage` and computes impact on the server. It does not insert, update, or delete role assignments.

The authenticated browser qualification produced:

- 10 permissions added
- 5 privileged additions
- 2 affected sessions in the final visual fixture run
- no scope expansion
- no self escalation

The commit decision remained `UNAVAILABLE`. IAM-A requires a bounded delegation rule and an independent approver for privileged authority changes; that workflow is not implemented in IAM-B. Custom-role writes are unavailable for the same reason. The UI does not simulate either capability.

Existing governed session-revocation and service-account APIs are reused. Qualification did not execute destructive revocation or create persistent credentials in the visual fixture.

## Navigation And Personas

Navigation, sidebar, command discovery, and user menus consume effective session capabilities. In TARGET mode, those capabilities are the intersection of legacy and target permissions, preserving the compatibility veto.

Browser persona qualification:

| Persona | Accepted navigation |
| --- | --- |
| Employee | Profile-only administration access; IAM admin hidden |
| SOC analyst | SOC workspaces visible; IAM admin hidden |
| IT operator | Operational workspaces visible; IAM admin, team, settings, and audit hidden |
| Identity administrator | Users, team, Identity & Access, audit, and settings visible |
| Super administrator | Full qualified administration surface visible |

Direct access without `access.view` resolves to `/unauthorized`.

## Browser Acceptance

The complete IAM route set above was reviewed in authenticated LEGACY, SHADOW, and TARGET sessions. The final post-refactor TARGET smoke re-reviewed the highest-risk data surfaces at desktop `1440x900` and mobile `390x844`:

- users: 67 rows
- assignments: 75 rows
- sessions: 38 rows
- identity providers: 3 rows
- service accounts: 4 rows
- authority audit: 105 rows

All six settled without document-level horizontal overflow at both viewports. The responsive matrix completed 50 route/viewport checks with zero overflow failures. The final browser console contained zero warnings and zero errors. The centralized browser client successfully completed the server-derived assignment preview after the UI/service module split.

An ephemeral local HttpOnly QA session cookie was installed through Chrome DevTools Protocol solely to review the protected localhost routes. No credential or session token is retained in this report.

## Engineering Evidence

| Gate | Result |
| --- | --- |
| Clean dependency install | PASS - 137 packages, 0 vulnerabilities |
| TypeScript | PASS |
| Unit tests | PASS - 217/217 |
| PostgreSQL integration | PASS - 42/42 |
| IAM-C administration audit | PASS - 24/24 |
| IAM-B protected route/API inventory | PASS - 40 pages; 177 handlers across 139 API files |
| R13.1 | PASS - 22/22 |
| R13.3 | PASS - 22/22 |
| R13.5 | PASS - 31/31 |
| Detection efficacy | PASS - 12/12 |
| Codebase audit | PASS - 0 oversized modules/components, 0 extreme lines |
| Static validation | PASS - 910 TypeScript files, 194 API routes |
| OpenAPI validation | PASS - 194 paths, 229 operations |
| R8 architecture | PASS - 27/27, 18 bounded hotspots, 0 cycles |
| R11 repository boundary | PASS - 37/37, 0 repository-to-service imports |
| OIDC verifier audit | PASS - exact `jose` 6.2.12 pin and full issuer/audience/algorithm/time/nonce/state/PKCE/JWKS checks |
| Active parity | PASS - 8 principals, 2,304 checks, 24 scopes, 0 differences |
| TARGET boundary | PASS - all four legacy/target combinations |
| Full quality gate | PASS |
| Production build | PASS |
| Docker build | PASS |

Qualified image manifest digest: `sha256:8abf3f1ba02b5633c749be81127f9d5ccf57fb37086a6e6d0fe5ccc9a2631d61`

Qualified image config digest: `sha256:fb3399f33452d20eb305fd241bc5c8522fd40f3c0f8c9bca3033ef4def8cfa00`

## Scope Closure

IAM-C is accepted. No Wave 3 work was started. No Agent or H13 qualification artifact was changed. The only open product limitation is deliberate and visible: privileged assignment commitment and custom-role writes require a future qualified delegation and independent-approval workflow.

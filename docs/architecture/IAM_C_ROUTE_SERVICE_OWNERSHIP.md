# IAM-C route and service ownership

## Boundary

`/team` and `/users` remain endpoint-observed operational identity experiences. They may pivot to authoritative access when an explicit identity link exists, but observations never create IAM authority.

`/admin/identity-access` is the authoritative IAM control plane. It reads the qualified IAM-B target model through `iam-admin.service.ts`; it does not reuse endpoint attribution as an authority source.

## Route map

| Route | Ownership | Backend source | Mutation boundary |
| --- | --- | --- | --- |
| `/admin/identity-access` | IAM overview | IAM-B principals, memberships, assignments, sessions, providers, audit | Read only |
| `/admin/identity-access/users` | Authoritative principal directory | IAM-B principals, identities, memberships and scopes | Read only in IAM-C |
| `/admin/identity-access/users/[principalId]` | Principal authority detail | IAM-B authority graph and effective-access explanation | Read only in IAM-C |
| `/admin/identity-access/groups` | Group directory | IAM-B groups, ownership, membership and assignments | External membership always read only; local writes unavailable until delegated administration is qualified |
| `/admin/identity-access/groups/[groupId]` | Group authority detail | IAM-B group/member/assignment graph | Read only in IAM-C |
| `/admin/identity-access/roles` | Canonical role catalog | IAM-B roles and exact permission catalog | Built-ins and compatibility roles read only; custom-role writes unavailable |
| `/admin/identity-access/roles/[roleId]` | Role composition detail | IAM-B role-permission relation | Read only in IAM-C |
| `/admin/identity-access/assignments` | Authority ledger and preview | IAM-B assignments plus backend-computed proposed authority | Preview only; commitment unavailable because no qualified delegation/approval workflow exists |
| `/admin/identity-access/sessions` | Session governance | `session-governance.service.ts` and IAM-B revision binding | Existing revoke operations remain server-authorized and audited |
| `/admin/identity-access/identity-providers` | Provider diagnostics | IAM-B provider and identity records | Read/diagnostic only; IAM-D owns provider configuration lifecycle |
| `/admin/identity-access/service-accounts` | Non-interactive identity lifecycle | Existing `service-account.service.ts` | Existing creation, rotation and disable/enable flows only |
| `/admin/identity-access/audit` | Authority chronology | IAM-B decision receipts and redacted security audit events | Read only |

## Permission ownership

IAM-C uses the existing `access.manage`, `service_accounts.manage`, and `audit.view` permissions. It adds no permission IDs and changes no role composition.

## Delegation decision

IAM-A requires independent approval for privileged assignment and role-change workflows. IAM-B does not implement a delegation policy or approval state machine. IAM-C therefore provides backend-computed impact preview but does not expose assignment commitment, privileged assignment, or custom-role authoring. This is an explicit authority boundary, not a UI placeholder.

## Mode truth

LEGACY and SHADOW expose target-model inspection, explanation, comparison, and preview without claiming that target-only changes control production authority. TARGET exposes that the target model is enforcing, while the legacy-denial compatibility veto remains active. The project default remains LEGACY.

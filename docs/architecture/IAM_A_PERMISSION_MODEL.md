# IAM-A Permission and Persona Model

Status: Proposed permission contract for IAM-B review
Catalog: `contracts/iam-permission-catalog-v1.json`
Evidence date: 2026-09-27

## Purpose

This document separates three concepts that the current five-role model partially combines:

- A product persona describes a person's job and expected workspace.
- A role is a reviewable set of permissions.
- A permission is one stable product action that can be assigned only through a scoped role assignment.

Personas never appear in authorization decisions. Display names never act as authority identifiers.

## Current catalog baseline

The current `Permission` union contains 96 IDs and `ROLE_PERMISSIONS` assigns them to five source-defined roles. IAM-A preserves those IDs in catalog v1 to prevent migration-time semantic drift. The catalog adds metadata without changing behavior:

```text
id
domain
description
privileged
allowed_scope_types
audit_required
policy_required
```

No wildcard, prefix, unknown, or display-name permission match is valid. Catalog v1 is an inventory of current actions, not approval of every current role bundle.

## Permission naming and compatibility

Most existing IDs already follow `domain.resource.action` or a shorter `resource.action` form. IAM-B should not rename them merely for aesthetic consistency. A later rename requires:

1. immutable old-to-new mapping;
2. decision parity fixtures;
3. dual-read compatibility;
4. explicit removal date;
5. no wildcard or prefix fallback.

The ambiguous families `actions.*`, `decisions.*`, and `notes.*` remain scoped to the existing insider-response workflow. They must not be reused for unrelated future domains.

## Metadata semantics

### Privileged

`privileged: true` means the action can change security posture, authority, credentials, sensitive evidence, another person's session, or deployment state. It does not automatically require future PIM activation, but it must be eligible for stricter assignment and policy rules.

### Audit required

`audit_required: true` means a successful or failed mutation/privileged decision requires an operation receipt. Authentication and authorization denial telemetry may add a separate decision receipt even when this field is false.

### Policy required

`policy_required: true` means role permission and scope are insufficient. The domain must validate current resource, state, assurance, approval, evidence, capability, freshness, or other contextual obligations before execution.

### Allowed scope types

Catalog scope types identify where a role assignment may originate. The operation still resolves to an exact environment for current RLS-protected customer data. `RESOURCE` is absent from catalog v1 because generic resource-scoped assignment is not yet enforceable.

## Existing-role assessment

| Existing role | Keep as target role? | Assessment |
| --- | --- | --- |
| `employee` | Replace with `employee_self_service` while retaining compatibility key | Narrow and understandable; self-resource semantics need future explicit policy |
| `it_operator` | Split | Mixes support, endpoint commands, remote control, remediation, privilege management, and SOC visibility |
| `soc_analyst` | Split | Includes detection management, incident management, network response, evidence export, and audit; broader than a default analyst |
| `it_admin` | Split | Combines endpoint, support, security response, policy, remediation, service-account, and settings authority |
| `super_admin` | Compatibility only | All current permissions except employee portal; violates target administration separation and future least privilege |

## Proposed built-in roles

These are authorization constructs, not job titles. Exact permissions must be seeded from reviewed arrays and verified against the catalog.

### `employee_self_service`

```text
employee.portal
```

Self-resource selection remains policy-bound. It does not grant access to another user by changing an ID.

### `support_operator`

```text
support.view
support.message
support.assign
support.note
support.resolve
support.escalate
support.remote.view
support.remote.control
support.remote.it_action
support.remote.end
users.view
devices.view
agents.view
remediation.view
```

`support.remote.elevation` is excluded from the default bundle and requires a separate privileged assignment plus step-up policy.

### `endpoint_operator`

```text
devices.view
devices.manage
devices.isolate
agents.view
agents.manage
agents.enroll
agents.release.view
agents.backend_readiness.view
agents.command.view
agents.command.create
agents.command.cancel
support.view
users.view
applications.view
network.view
network.connection.view
network.sensor.view
remediation.view
remediation.manage
privilege.view
privilege.manage
policies.view
```

Credential revocation, privilege approval, policy authoring, and remediation approval are excluded by default.

### `soc_analyst`

```text
dashboard.view
incidents.view
incidents.manage
decisions.view
decisions.assign
investigations.manage
approvals.request
actions.prepare
notes.create
devices.view
agents.view
agents.command.view
users.view
applications.view
network.view
network.connection.view
network.evidence.view
network.investigation.create
network.investigation.update
network.action.request_block
network.action.request_isolation
network.sensor.view
risk.view
soc.view
detections.view
hunting.view
hunting.manage
remediation.view
privilege.view
```

Execution, approval, risk acceptance, evidence export, audit access, and detection modification are not default analyst permissions.

### `detection_engineer`

```text
dashboard.view
soc.view
incidents.view
detections.view
detections.manage
hunting.view
hunting.manage
hunting.export
policies.view
analytics.view
agents.view
agents.release.view
network.view
network.evidence.view
evidence.export
```

Detection management does not imply incident response execution or endpoint administration.

### `security_admin`

```text
dashboard.view
decisions.view
decisions.assign
decisions.manage
investigations.manage
approvals.request
approvals.review
actions.prepare
actions.execute
evidence.export
notes.create
notes.manage
incidents.view
incidents.manage
soc.view
soc.response.manage
detections.view
detections.manage
hunting.view
hunting.manage
hunting.export
exposure.sync
exposure.criticality.manage
policies.view
policies.manage
policies.rollout
remediation.view
remediation.manage
remediation.approve
privilege.view
privilege.manage
privilege.approve
network.view
network.evidence.view
network.investigation.create
network.investigation.update
network.action.request_block
network.action.request_isolation
network.risk.accept
audit.view
```

Identity-role administration, service-account administration, platform restore, and audit export are excluded. Domain SoD still blocks self-approval.

### `audit_reader`

```text
dashboard.view
devices.view
agents.view
agents.release.view
agents.backend_readiness.view
agents.command.view
users.view
applications.view
network.view
network.connection.view
network.evidence.view
network.sensor.view
risk.view
incidents.view
policies.view
compliance.view
vulnerabilities.view
analytics.view
organization.view
integrations.view
access.view
audit.view
soc.view
detections.view
hunting.view
remediation.view
privilege.view
```

`audit.export`, `evidence.export`, and `network.export` are separate privileged assignments because export changes the disclosure boundary.

### `tenant_identity_admin`

```text
users.view
users.manage
team.view
team.manage
organization.view
organization.manage
organization.environments.manage
organization.roles.manage
organization.directory.manage
access.view
access.manage
settings.view
service_accounts.manage
audit.view
```

This role does not grant SOC evidence, response, detection, endpoint command, or platform restore authority. IAM-B uses existing IDs for compatibility; IAM-C should split membership, group, role, assignment, provider, and session permissions before exposing administration UI.

### `super_admin_legacy`

This role preserves the current `super_admin` decision set during migration. It is hidden from new assignment APIs, cannot be selected for SCIM/OIDC mapping, and must be removed only after every holder has reviewed replacement assignments.

## Persona, role, and permission matrix

`D` means default role assignment, `O` means optional separately reviewed assignment, and `N` means not expected for the persona.

| Persona | Employee | Support | Endpoint | SOC analyst | Detection engineer | Security admin | Audit reader | Tenant identity admin | Platform control |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Employee / End User | D | N | N | N | N | N | N | N | N |
| IT Support | N | D | O | N | N | N | N | N | N |
| Endpoint Operator | N | O | D | N | N | N | N | N | N |
| SOC Analyst | N | N | N | D | O | N | O | N | N |
| Detection Engineer | N | N | N | O | D | N | O | N | N |
| SOC Manager / Security Administrator | N | N | O | O | O | D | O | N | N |
| Auditor / Read Only | N | N | N | N | N | N | D | N | N |
| Identity / Tenant Administrator | N | N | N | N | N | N | O | D | N |
| Platform Administrator | N | N | N | N | N | N | O | N | D, outside tenant IAM-B |
| Service Account | N | N | N | N | N | N | N | N | Restricted service role only |

## Permission-family matrix

This summarizes intended role ownership. The machine-readable catalog remains authoritative for individual permission metadata.

| Permission family | Support | Endpoint | SOC analyst | Detection engineer | Security admin | Audit reader | Tenant identity admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `support.*` | Operate | View as needed | Message/escalate only when separately assigned | None | Oversight only | Read only if required | None |
| `devices.*`, `agents.*` | View | Operate | View | View | Approve security-sensitive actions only when required | View | None |
| `incidents.*`, `decisions.*`, `notes.*` | None | View only | Investigate/manage | View | Govern/approve/execute | View | None |
| `detections.*`, `hunting.*` | None | View only | View/hunt | Manage | Govern/manage | View | None |
| `network.*` | View relevant context | Operate sensors | Investigate/request response | Evidence/hunt | Approve/manage security response | View | None |
| `policies.*`, `privilege.*`, `remediation.*` | View relevant state | Operate without approval | View/request | View | Manage/approve | View | None |
| `users.*`, `team.*`, `organization.*`, `access.*` | User lookup only | User lookup only | User lookup only | None | User lookup only | Review only | Manage |
| `audit.*`, exports | None by default | None by default | Optional read | Evidence export only | Audit read; export separate | Read; export separate | Authority audit read |
| `service_accounts.*` | None | None | None | None | None by default | Review only | Manage |
| `platform.restore.*`, retention | None | None | None | None | None | Review only | None; deployment control only |

## Conflict semantics

- Multiple active roles are additive within their valid scopes.
- There are no negative permissions or per-user direct grants in IAM-B.
- Expired or not-yet-active assignments contribute nothing.
- A narrower assignment never broadens another assignment.
- Principal-kind restrictions and contextual/domain policy deny even when a role allows.
- SoD constraints deny the conflicting transaction; they do not silently remove unrelated permissions.
- Unknown catalog IDs fail closed at write and evaluation time.

## Permission administration

IAM-B seeds built-in roles and catalog entries but does not expose role editing. IAM-C may add custom roles only after it has:

1. immutable role keys;
2. permission catalog validation;
3. privileged-role classification;
4. transitive impact preview for group assignments;
5. self-assignment prevention;
6. versioned optimistic writes;
7. decision/audit receipts;
8. rollback and retired-role behavior.

Custom roles cannot include a permission whose allowed scope excludes the assignment scope or whose principal-kind constraints conflict with the target principal.

## Frontend projection

The frontend receives effective capability IDs for one selected scope and an authority revision. It may:

- show an allowed action;
- disable an action with a safe reason key;
- omit an irrelevant workspace.

It may not infer permissions from role names, persona selection, route visibility, or client storage. Direct API and server-rendered service authorization remains mandatory.

## Catalog evolution

- Catalog versions are append-only within a released major version.
- Removing or changing semantic meaning requires a new catalog version and migration.
- New privileged permissions receive explicit role-review fixtures and negative tests.
- Built-in roles never acquire a new permission automatically.
- Service-account compatibility is opt-in metadata, not inferred from `.view` naming.
- A catalog change alone never alters persisted role-permission rows without an explicit seeded migration and audit record.

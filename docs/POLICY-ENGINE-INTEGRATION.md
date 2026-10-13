# External Policy Engine Integration

## Ownership boundary

Insideer Eye manages policy intent, versions, scope, controls, exceptions and approval state. It does not evaluate or enforce policy.

The external Policy Engine will own:

- condition evaluation
- effective-policy calculation
- conflict detection
- simulation
- deployment orchestration
- agent acknowledgement
- enforcement result and rollback state

## Current API preparation

- `GET /api/policies`
- `POST /api/policies`
- `GET /api/policies/{policyId}`
- `PUT /api/policies/{policyId}`
- `GET /api/policies/{policyId}/evaluation`

Policy mutations are runtime-validated. Updates carry a mandatory revision and return `VERSION_CONFLICT` instead of silently overwriting a newer edit.

## Acceptance semantics

A `202 Accepted` response means Backend Core accepted policy intent. It does not mean the external Policy Engine evaluated, deployed or enforced the policy.

## Deferred adapter work

- signed service-to-service authentication
- generated SDK integration
- `If-Match` transport and real ETags
- field-level version diff
- deployment-ring orchestration
- external engine health and retry policies

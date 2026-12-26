# Agent Backend Contracts

## Required production architecture

```text
Insideer Eye Web
  → Backend API Gateway
  → Backend Core
  → Agent Control Plane
  → Endpoint Agent
```

The browser must never call the endpoint agent, certificate authority, artifact repository or command channel directly.

## Enrollment contract

`AgentEnrollmentRequest` contains operating system, architecture, release channel, assignment scope, deployment method, expiry, business reason and idempotency key. It intentionally contains no secret.

Production Backend Core is responsible for returning a short-lived enrollment contract bound to:

- tenant, organization and environment;
- device enrollment identity;
- policy, department and site;
- expiration and one-time use;
- signed artifact manifest;
- backend-issued mTLS certificate flow;
- audit and correlation IDs.

## Heartbeat contract

The frontend expects normalized heartbeat state including last-seen time, age, agent version, policy acknowledgement, telemetry freshness and last error. Heartbeats are ingested by the Agent Control Plane, not by the browser.

## Release contract

The release catalog expects version, channel, OS, architecture, signature state, artifact state, release date, support end date and adoption percentage. Artifact URLs and signing material must remain backend-only.

## Remote actions

This sprint does not add remote execution. Future command contracts must support draft, approval, queued, acknowledged, running, verifying, completed, failed, rolled-back, cancelled and expired states with reason, scope preview, verification result and audit reference.


## Windows native evidence additions (beta.6 candidate)

`metadata.nativeProcessCreationTime100ns` is a decimal uint64 string, never a JavaScript number. It preserves exact Windows process generations even when actor-token access is unavailable. Missing process ownership stays missing; artifact-signature caching cannot supply a user SID.

The optional native file-audit provider sends `file_write_access` with `behavior.operationSemantics=AUDITED_ACCESS_USED`, partial truth/coverage, a hashed native subject SID, record ID and original timestamp. This proves audited access-right use, including possible directory access, not a completed copy/delete or a human attribution. Backend ingestion validates the evidence shape. It does not promote the producer's assertions into independently verified collection coverage.

Investigation views keep this evidence separate from filesystem changes, correlated transfers and device presence. Audit access and correlated transfers are excluded from the frozen-model event counts to prevent counting overlapping providers as independent user actions. System/service principals and unattributed presence are also excluded. A SID hash is bound to a directory user only through an explicit tenant/organization/environment/device-scoped verified binding. No full-day coverage or AI score is inferred from healthy providers, missing events or an endpoint's owner.

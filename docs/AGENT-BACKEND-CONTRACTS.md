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

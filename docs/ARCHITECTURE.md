# Architecture

## Product boundary

INSIDEER EYE is a decision and governance control plane. Endpoint collection, network sensing, identity enforcement and destructive response remain external providers.

## P0 vertical slice

```text
Collector / Simulator
  → authenticated telemetry API
  → strict normalized schema
  → privacy minimization
  → idempotent event repository
  → deterministic rule engine
  → explainable risk engine
  → incident + evidence repository
  → analyst-governed response request
  → approval
  → provider result
  → verification
  → immutable audit event
```

## Persistence modes

- `postgres`: mandatory in production. Uses `DATABASE_URL` and SQL migrations.
- `development`: atomic JSON development store. The repository factory refuses this mode in production.

React components never access the database. API routes call services, and services call repository interfaces.

## Tenant boundary

Every operational record contains `tenantId`, `organizationId`, and `environmentId`. Collector credentials are bound to a fixed scope. Analyst APIs derive scope from the authenticated session and reject cross-tenant environment requests.

## Data truth

Telemetry and evidence explicitly distinguish `provider_observed`, `simulated`, `delayed`, and `partial`. A provider execution result moves an action to `verification_pending`, never directly to `verified`.

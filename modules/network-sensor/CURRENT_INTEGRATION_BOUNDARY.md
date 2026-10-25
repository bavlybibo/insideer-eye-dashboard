# Current Integration Boundary - Network Team

## Source aliases

- `DASHBOARD_ROOT`: active Dashboard `0.63.3-r13.5-product-language-states`.
- `AGENT_ROOT`: active A2D3 Agent development snapshot `0.20.0-beta.4`.
- `SEALED_H13_ROOT`: immutable RC19 7R8 H13 reference.

## Current truth

- `/network` and `/api/network/*` exist.
- `DASHBOARD_ROOT/src/services/operational-network.service.ts` builds network paths/domains/graph/sensors from endpoint Agent telemetry and the Agent repository.
- `DASHBOARD_ROOT/src/platform/modules/manifests/network-center.ts` currently uses provider `agent` and capabilities `network.workspace` and `network.entity-extension`.
- `DASHBOARD_ROOT/openapi/insideer-eye-api.yaml` declares Network view schemas with `additionalProperties: true`; these are not strict ingestion contracts.
- No independent sensor registration, ingestion, canonical network persistence, or sensor credential lifecycle is present in migrations 001-045.

## Required separation

The new domain must coexist with the Agent-derived path during migration. It cannot reuse `agentId` as sensor identity or require endpoint telemetry. Independent source truth must be labeled and queryable even when no endpoint link exists.

## Proposed central changes

- Module registration `insideer.network` and versioned `network.*` capabilities.
- Strict producer schemas and sensor credential lifecycle.
- Forward-only scoped/RLS migrations.
- Provider-neutral repository/service implementation.
- OpenAPI schemas, pagination/filter semantics, module health, and empty/error states.
- Optional correlation adapter to endpoint/process/user identities.

These changes require review and are not applied by this package.

## Integration sequence

1. Approve canonical contracts/identity/retention.
2. Prove adapter/normalizer/detections independently.
3. Review and apply forward-only backend migration/repository/API.
4. Run RLS, replay, performance, and live qualification.
5. Register module/health capabilities.
6. Adapt existing Network workspace to provider-neutral repositories.

## Non-claims

This package does not claim that current Network pages prove an independent sensor, that proposed schemas are authoritative, or that live network collection exists.


# Network API Contracts

All browser requests terminate at the Insideer Eye Backend API Gateway. Tenant and environment identifiers supplied by the browser are request context only; Backend Core remains authoritative for authorization and scope.

## Read contracts

- `GET /api/network/summary`
- `GET /api/network/decisions`
- `GET /api/network/connections`
- `GET /api/network/connections/:connectionId`
- `GET /api/network/domains`
- `GET /api/network/domains/:domainId`
- `GET /api/network/events`
- `GET /api/network/graph`
- `GET /api/network/sensors`
- `GET /api/network/sensors/:sensorId`
- `GET /api/network/investigations`
- `GET /api/network/investigations/:investigationId`

List endpoints use the shared query contract and may accept `search`, `filter[...]`, `sort`, `direction`, `cursor`, `page`, `pageSize`, `timeRange`, `environmentId`, `fields` and `include`. Filtering, sorting and pagination are represented as server-driven contracts rather than full-dataset browser operations.

## Investigation contracts

- `POST /api/network/investigations`
- `PATCH /api/network/investigations/:investigationId`

Creating or updating an investigation requires Zod-validated input and the appropriate `network.investigation.*` permission. Updates can include status, priority, owner and analyst notes, and require a reason so the backend can prepare an audit event.

## Reviewed action-request contracts

- `POST /api/network/actions/request-block`
- `POST /api/network/actions/request-isolation`
- `POST /api/network/actions/accept-risk`
- `POST /api/network/actions/request-allowlist`

Each endpoint enforces its own action discriminator and permission. Requests include reason, target context, request timestamp and idempotency preparation. Mock responses are accepted control-plane intents with audit references; `executionPerformed` remains `false`.

## Sensor and export contracts

- `POST /api/network/sensors/:sensorId/actions`
- `POST /api/network/connections/export`

Sensor actions support reviewed connection-test and reconnect intents only. They do not receive credentials and do not contact a sensor from the browser. Connection export creates a job contract; it does not synchronously export an enterprise dataset from browser memory.

## Runtime validation and scoping

Schemas live in `src/schemas/network.schema.ts`. Domain models live in `src/types/network.ts`. API routes validate query, body and dynamic parameters before invoking service adapters. Successful payloads are recursively scoped to the authenticated tenant, organization and environment.

The generated OpenAPI 3.1 source is `openapi/insideer-eye-api.yaml`.

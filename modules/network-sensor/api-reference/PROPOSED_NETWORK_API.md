# PROPOSED Network API v1

Status: PROPOSED - DO NOT IMPLEMENT IN CURRENT PRODUCT WITHOUT APPROVAL

## Producer routes

| Method | Route | Permission/auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/network/v1/sensors/register` | scoped sensor bootstrap | exchange one-time bootstrap for sensor identity/credential |
| POST | `/api/network/v1/sensors/{sensorId}/heartbeat` | sensor credential | health, sources, queue, capabilities, freshness |
| POST | `/api/network/v1/observations/batch` | sensor credential | canonical observation batch with per-item disposition |

Batch response must classify each observation as accepted, duplicate, retryable failure, or permanent rejection. Credential scope is authoritative; body scope must exactly match.

## Consumer routes

Keep existing route families but return strict provider-neutral records:

- `GET /api/network/summary`
- `GET /api/network/connections`
- `GET /api/network/domains`
- `GET /api/network/events`
- `GET /api/network/sensors`
- `GET /api/network/assets`
- existing investigation routes

## List semantics

Required filters: time range, sensor, source/destination IP, source/destination port, protocol, domain, asset, truth/provenance, detection/severity. Default stable sort is event time descending then canonical ID ascending. `pageSize` is 1-250. High-volume streams should add opaque cursor pagination. Responses include exact scope, correlation ID, provider, freshness, and pagination.

## Error model

Use explicit codes for malformed, unsupported schema, authentication, scope mismatch, permission denied, duplicate, rate limited, provider unavailable, retryable storage failure, and permanent rejection. Never return a success envelope for an unpersisted authoritative record.


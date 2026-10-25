# Agent API v1

Base path: `/api/agent/v1`. These endpoints use Agent credentials rather than browser sessions.

## Required headers after enrollment

```text
Authorization: Bearer ie_agent_<redacted>
X-Agent-ID: agent_...
X-Agent-Version: 0.1.0
X-Request-ID: UUID
Idempotency-Key: UUID (mutations where applicable)
```

The server derives all scope from the credential record. Body scope fields that conflict with that identity are rejected.

## Enrollment

`POST /api/agent/v1/enroll` exchanges a one-time enrollment ID/token for an Agent ID and opaque credential. Raw credentials are returned once and persisted only as scrypt hashes.

## Heartbeat

`POST /api/agent/v1/heartbeat` accepts health, resources, policy acknowledgement, queue depth, clock skew, integrity, and five sensor states. Display status and health score are calculated server-side.

## Event batches

`POST /api/agent/v1/events/batch` accepts at most the configured maximum (100 by default). Each event is validated, privacy-checked, scope-injected, deduplicated by event ID, and passed to the existing telemetry ingestion pipeline.

## Policy

`GET /api/agent/v1/policy` returns `AgentPolicyDocument`, `ETag`, and supports `If-None-Match` / `304 Not Modified`. Privacy defaults prohibit raw file content, screens, keystrokes, clipboard content, messages, and packet content.

## Commands

- `GET /api/agent/v1/commands`
- `POST /api/agent/v1/commands/:commandId/ack`
- `POST /api/agent/v1/commands/:commandId/result`

Allowed types only: `collect_snapshot`, `refresh_policy`, `flush_event_queue`, `restart_agent`, and `run_connection_test`. Arbitrary commands, executable paths, scripts, URLs, registry changes, firewall changes, and deletion paths are rejected.

State model:

```text
draft → approval_pending → approved → queued → delivered
→ acknowledged → running → verifying → completed | failed
```

Terminal alternatives include cancelled, expired, and rolled_back. Every transition is immutable and version-checked.

## Error model

Responses use the normal INSIDEER EYE API envelope and stable codes such as `AGENT_CREDENTIAL_INVALID`, `ENROLLMENT_EXPIRED`, `SCOPE_MISMATCH`, `BATCH_LIMIT_EXCEEDED`, `INVALID_COMMAND_TRANSITION`, and `COMMAND_VERSION_CONFLICT`. Credentials, hashes, database errors, and stack traces are never returned.

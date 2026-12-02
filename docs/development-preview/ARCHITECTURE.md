# Windows development architecture

This diagram describes the implemented Windows release scope. Linux work and existing AI work awaiting integration are planned tracks; neither is activated by this preview.

```mermaid
flowchart LR
  A["Windows Agent<br/>DPAPI identity · private ACLs<br/>durable intent/result journal"] -->|"authenticated heartbeat, telemetry, results"| B["Control plane / Backend API<br/>schema, identity, scope, signature checks"]
  B -->|"signed commands and validated policy"| A
  B -->|"scoped transactions and RLS"| P[("PostgreSQL 16.16<br/>events · results · authoritative audit")]
  D["Dashboard browser<br/>authorized operator"] -->|"authenticated scoped API"| B
  S["Separate scheduler<br/>scoped internal authority"] -->|"scheduled work and readiness heartbeat"| B
```

## Command recovery boundary

A verified command is separate from an executed action. The Agent journals intent before action and an immutable result before its first delivery attempt. Pending results survive restart and retry with the same valid identity. Backend terminal state, result and authoritative audit commit within the reviewed transaction; an authenticated matching acknowledgement permits the journal to mark delivery. Duplicate result delivery is not proof of duplicate action execution.

The demonstrated real result recovered after interruption, committed once, survived a deliberately lost successful response and obtained a genuine retry acknowledgement. Independent historical exactly-once external-action attribution remains NOT_VERIFIED. A crash between an external effect and durable result persistence can remain indeterminate; do not clear the journal, nonce history or uncertainty.

## Trust and deployment

Production service mode retains HTTPS/mTLS, approved scope, policy and command trust requirements. The earlier loopback legacy-bearer development test is not a remote deployment qualification or automatic fallback. Endpoint installations never receive PostgreSQL owner credentials. Browser operator sessions, Agent credentials, scheduler authority and provider administration are separate boundaries.

Runtime is not the database owner. The restricted application role is NOSUPERUSER/NOBYPASSRLS. The reviewed scheduler role deliberately has BYPASSRLS for governed internal jobs and must remain separate from ordinary requests. Provider-admin is NOBYPASSRLS, with narrowly scoped identity writes and append-only event history.

# A shared control plane, platform-specific endpoints

Windows and Linux retain separate native implementations and device identities. Both target one Backend contract family, one PostgreSQL database and one Dashboard. The diagram describes that architecture; Linux current-source compatibility and simultaneous native operation remain under review.

![Shared architecture](system-overview.svg)

## Trust boundaries

- Endpoint: native observation, local policy bounds, signed command verification, durable nonce state and protected delivery state. Windows uses DPAPI and ACLs; Linux must use its actual supported private-state protections rather than imitate DPAPI.
- Authenticated control plane: route schema validation, credential lifetime/revocation, identity/device/scope binding, capability checks and command lifecycle authorization.
- PostgreSQL: transaction-local authenticated scope, RLS, constraints, version checks and authoritative audit persistence. Result, terminal-state and audit writes share the intended transaction boundary.
- Dashboard: operator-authorized views of committed and observed state. Unsupported, stale, unavailable and unverified states must remain distinct.
- Scheduler: separate restricted authority. It is not an interactive operator or a bootstrap-owner process.

## Command-result recovery

```mermaid
sequenceDiagram
    participant A as Endpoint Agent
    participant J as Protected journal
    participant B as Shared Backend
    participant P as PostgreSQL
    participant D as Dashboard
    A->>J: Persist execution intent
    A->>A: Execute authorized action
    A->>J: Persist immutable result
    A->>B: Authenticated result submission
    B->>P: Atomic outcome and audit transaction
    P-->>B: COMMIT
    Note over A,B: A lost response can cause identical redelivery
    A->>B: Natural retry with same result
    B-->>A: Genuine idempotent acknowledgement
    A->>J: Mark delivered
    D->>B: Authorized committed-state read
```

Execution authorization expiry, Agent authentication expiry and delivery of an already-produced result are different contracts. Never fabricate success after a crash between an external effect and durable result persistence. Database duplicate suppression is not proof that an external action ran exactly once.

## Database roles

| Principal | Purpose |
| :--- | :--- |
| Bootstrap owner | Explicit setup, ordered migrations and reviewed grants only. |
| `insideer_runtime` | Restricted authenticated application requests, scoped transactions and RLS. |
| `insideer_scheduler` | Separate governed internal work. |
| `insideer_provider_admin` | Reviewed identity-administration authority, separate from request runtime. |

The accepted fresh catalog contained 47 migrations, 115 FORCE-RLS tables, 131 policies and 20 helper definitions. Definition and behavior checks matter in addition to counts. [Database workflow](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/development-preview/DATABASE_SETUP.md).

## Source ownership

[Agent ownership and Rust architecture](https://github.com/bavlybibo/insideer-eye-agent/blob/1dc8ecef3aca8bd30b0eee01d0e6a95f32a652b1/docs/architecture/AGENT-SOURCE-ARCHITECTURE.md) · [Backend security model](https://github.com/bavlybibo/insideer-eye-dashboard/blob/1cd5e8edd423941643f84793ecbf4aaf27123627/docs/SECURITY_MODEL.md) · [Shared protocol](https://github.com/bavlybibo/insideer-eye-agent/blob/1dc8ecef3aca8bd30b0eee01d0e6a95f32a652b1/docs/reference/PROTOCOL.md)

Preserve platform capability differences. The Dashboard must not advertise a Windows-only action on Linux, infer coverage from a configured provider alone or turn synthetic fixtures into live endpoint evidence. AI model work is excluded from this baseline; existing integration boundaries remain dormant.

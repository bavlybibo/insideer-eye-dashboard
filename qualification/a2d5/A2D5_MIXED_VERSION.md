# A2D5 P1 Mixed-Version Compatibility

Date: 2026-10-18

## Claimed compatibility window

The smallest supported matrix is bounded to the current Dashboard candidate,
the current Agent `0.20.0-beta.5`, and the immediately previous accepted Agent
`0.20.0-beta.4` where existing contract audits declare compatibility. Historical
versions outside that window are unsupported unless separately qualified.

| Dashboard | Agent | Expected status | Required proof |
| --- | --- | --- | --- |
| A2D5 P1 candidate | `0.20.0-beta.5` | Supported | Contract audit, heartbeat/event/policy/command representation, current state |
| A2D5 P1 candidate | `0.20.0-beta.4` | Compatibility window | Existing versioned fixtures and graceful unsupported-capability handling |
| Accepted A2D5 P0 Dashboard | `0.20.0-beta.5` | Supported | P1 adds no product contract or schema migration |

## Safety invariants

- Enrollment, heartbeat, sensor, event, policy, and command envelopes remain
  versioned and scope-bound.
- Controls are gated by advertised capabilities; an older Agent does not receive
  a command it does not advertise.
- Unknown fields remain forward-compatible where the contract permits them;
  unsupported required semantics fail explicitly.
- No version string substitutes for exact source and package identity.

The current P1 change set is release tooling and documentation only. It does not
change Dashboard/Agent API contracts, migrations, sensors, response commands,
or file-provenance behavior.


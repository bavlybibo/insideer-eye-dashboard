# A2D5 P1 Mixed-Version Compatibility

Date: 2026-10-19

## Contract window

The declared minimum matrix is bounded to the current Dashboard candidate, the
current Agent `0.20.0-beta.5`, and the newest formally supported previous Agent
`0.20.0-beta.3`. Although beta.4 was an accepted development milestone, it is
not listed in `contracts/agent/compatibility.json` and is not silently promoted
into the support window.

| Dashboard | Agent | Contract result | Runtime result |
| --- | --- | --- | --- |
| A2D5 P1 candidate | `0.20.0-beta.5` | Supported; 53/53 connected-experience contract checks passed | No new Agent runtime was created; accepted Agent source gates passed |
| A2D5 P1 candidate | `0.20.0-beta.3` | Supported previous baseline | `BLOCKED_SAFE_RUNTIME_REQUIRED`; no disposable previous-Agent runtime |
| Accepted A2D5 P0 Dashboard | `0.20.0-beta.5` | Supported; P1 changes no product contract or migration | Accepted P0 runtime authority retained |

Enrollment, heartbeat, event, policy receipt, command discovery, and capability
gating remain versioned and scope-bound. Older Agents must not receive controls
they do not advertise. Static contract qualification is green, but live
mixed-version runtime qualification is incomplete; this gate is `PARTIAL`.

P1 changes no Dashboard/Agent API contract, migration, sensor, response command,
or file-provenance behavior.


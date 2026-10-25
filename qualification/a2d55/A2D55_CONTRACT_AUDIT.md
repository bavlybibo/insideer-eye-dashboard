# A2D5.5 Contract Audit

Date: 2026-10-21

## Identities

- Dashboard runtime commit: `f0fba6d0bb94d4e714214ee6d43c083caf20c982`
- Agent commit: `c249e0c26bd844fe71469cbe8d5771584cd7e6b4`
- Agent version: `0.20.0-beta.5`
- Contract Authority: `1.4`
- Heartbeat schema: `1.3`
- Canonical sensors: 11, including `session_presence`
- Safe commands: 23

## Results

| Audit | Result |
| --- | --- |
| Exact Agent source convergence | 937/937 PASS |
| Dashboard contract verification | 6/6 PASS |
| Agent source/contract validator | 1036/1036 PASS |
| Agent Contract Authority | 22/22 PASS |
| Agent provider/truth audit | 20/20 PASS |
| Dashboard feature parity matrix | 86 features, PASS |
| Agent repository regression | 40/40 PASS |

## Drift found and closed

1. The convergence parser assumed exactly 10 sensors. It now reads the declared Rust array length and validates the current 11-sensor catalog.
2. Dashboard parity classified `session_presence` as unsupported despite current Agent ownership and heartbeat 1.3 support. It is now represented as implemented, advertised and read-only.
3. The Agent Dashboard verifier and its smoke assertion accepted a beta.3 prefix instead of the exact current beta.5 baseline. Both now require `0.20.0-beta.5`.
4. The generated parity matrix is bound to Agent commit `c249e0c26bd844fe71469cbe8d5771584cd7e6b4` and has SHA-256 `e488cbcc236ad94decd0ebc53cf65f62a393fb6827fc32bb7cf63af92de97d0a`.
5. Agent and Dashboard Contract Authority manifests remain byte-identical.

## Semantics

- Unknown/new values are not mapped to healthy, supported or successful.
- `false`, `null`, absent and unavailable remain distinct in typed contracts.
- IDs that cross JavaScript use string representation where precision could exceed safe integer range.
- Timestamps remain ISO-8601 on the wire and are rendered through deterministic UTC formatting at hydration boundaries.
- Exact process action authority remains PID plus observed start time; no PID-only fallback was found.
- File truth remains bounded: FILE_OPEN unavailable, write/create/delete observed, copy correlated, and no exact source-to-destination or browser-causality claim.
- Agent continues to expose no arbitrary remote shell.

## Candidate consequence

The Agent Rust source and `Cargo.lock` changed. No final Agent package identity is issued by this milestone. A fresh Windows-native package build and qualification is required on a safe Windows host.

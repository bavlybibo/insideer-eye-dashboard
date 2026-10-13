# Dashboard ↔ external Agent contract

This directory is the only Agent release boundary shipped with the Dashboard after A1.

- Dashboard release: `0.63.3-r13.5-product-language-states`
- Current external Windows Agent baseline: `0.20.0-beta.3`
- API contract: `agent-control-v1` under `/api/agent/v1`
- Authorization is capability-negotiated; a version string never grants a capability.
- Rust source, Cargo projects, Windows binaries, MSI packaging, service installers and Agent updater code are owned by the separate Agent product and MUST NOT be added to this repository.

`dashboard-agent-contract.json` lists the Dashboard-owned Agent API surface. `compatibility.json` records supported/legacy compatibility posture without importing endpoint implementation source.

A2 will update the separate Agent product for the R7 Service Desk lifecycle while preserving this repository boundary.

## A2 R7 Support contract

Agent 0.20 consumes the employee-safe `employee-support-r7-v2` projection. IAM assignee IDs, endpoint identity keys, escalation reason and internal notes remain Dashboard-only.

## P2.1 Connected Experience / A2D1

Contract Authority 1.4 is mirrored byte-for-byte under `contracts/agent/authority`. Current Agents prefer `support-delta-v2`, bind heartbeat acceptance to `authority-bound-v2`, and require `policy-authority-bound-v1` in production. Dashboard accepts heartbeat schemas 1.0 and 1.1 intentionally; 1.1 preserves structured provider quality. One correlation ID identifies a logical operation while each retry receives a fresh request ID. The legacy `support-wait-v1` and additive v1 heartbeat receipt remain compatibility paths for older Agents. A discontinuous delta cursor never becomes incremental state: the Agent must obtain an authoritative snapshot before rebasing.

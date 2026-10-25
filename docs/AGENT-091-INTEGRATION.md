# Agent 0.9.1 dashboard integration

## Data flow

```text
Agent 0.9.1
  ├─ enrollment / existing scoped credential
  ├─ heartbeat + enterprise posture
  ├─ normalized telemetry v2
  ├─ software inventory
  ├─ policy polling
  └─ command poll / ACK / result
          │
          v
INSIDEER EYE 0.48.1 control plane
  ├─ managed_agents + heartbeats + telemetry
  ├─ agent_software_inventory
  ├─ agent_exposure_assessments
  ├─ 23-command governed response plane
  ├─ bounded hunting service
  └─ investigation timeline / causality graph
          │
          v
Endpoint Control UI
  ├─ Detection
  ├─ Investigation
  ├─ Exposure
  ├─ Enterprise
  ├─ Hunting
  ├─ Policy
  └─ Response actions
```

## Existing enrollment upgrade

Agent identity and credentials do not need to be reset when upgrading an endpoint from 0.5.x to the historical 0.9.1 compatibility contract. An authenticated heartbeat reporting exact version `0.9.1` refreshes the managed endpoint to the historical 28-capability profile. This makes the new UI and command surfaces available without duplicating the endpoint record.

## Telemetry contract

Schema 1.0 remains accepted. Schema 2.0 adds normalized category/action/outcome, stable pseudonymous entity IDs, process causality and MITRE evidence mappings. The event pipeline remains metadata-only and rejects prohibited content fields.

## Response contract

The dashboard supports 23 fixed commands. High-impact operations remain disabled by default in policy, require administrator RBAC, can require human approval and are revalidated by local Agent gates. There is no arbitrary shell/script command.

## Exposure and hunting

Software inventory is bounded to 1,500 items per snapshot. Exposure enrichment is separated from endpoint collection. The default dashboard state intentionally returns no CVEs until a governed provider is connected.

Hunting is read-only structured JSON, not arbitrary SQL. The server enforces a 168-hour time window, 12 filters, 24 projected fields and 500 output rows.

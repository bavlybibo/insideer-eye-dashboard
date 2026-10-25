# Network Team Source Reference Index

## Snapshot purpose

`source-reference/` is a curated, read-only snapshot of the actual Agent and Dashboard integration boundaries inspected for this handoff. It is not a new authority source and contains no runtime database, credentials, packet captures, customer data, or local environment configuration.

Repository aliases:

- `AGENT_ROOT`: active A2D3 Agent development tree, package `insideer-eye-agent` `0.20.0-beta.4`.
- `DASHBOARD_ROOT`: active Phase 8 Dashboard development tree, package `insideer-eye` `0.63.3-r13.5-product-language-states`.
- `SEALED_H13`: immutable Windows qualification baseline; untouched during generation.

## Existing network surface

- `source-reference/dashboard/src/platform/modules/manifests/network-center.ts`: canonical `network-center` module registration and capabilities.
- `source-reference/dashboard/src/services/operational-network.service.ts`: current Agent-derived network projection. It is an integration reference, not an independent sensor implementation.
- `source-reference/dashboard/src/app/api/network/`: current RBAC-protected read and governed-action routes.
- `source-reference/dashboard/src/types/network.ts`: current product view model.
- `source-reference/dashboard/openapi/insideer-eye-api.yaml`: current API authority; inspected network schemas are permissive and require tightening through normal OpenAPI ownership.
- `source-reference/agent/src/sensors/parts/network.rs` and `src/models/telemetry.rs`: endpoint-observed network telemetry. Do not relabel it as independently observed network truth.

## Cross-cutting authority

- `source-reference/agent/contracts/authority/` and `src/models/truth_contract.rs`: current truth and quality semantics.
- `source-reference/dashboard/src/types/{auth,tenancy,iam-authorization}.ts` and `src/services/iam/authorization-core.ts`: current RBAC and tenant/org/environment scope.
- `source-reference/dashboard/src/lib/detection-evidence-v1-contract.ts`, detection schema/service/store, and migrations `040`/`041`: immutable DetectionEvidenceV1 integration boundary. Reuse it; do not fork it.
- Selected SOC/IAM migrations show current FORCE RLS and evidence ownership patterns.

## Proposal boundaries

1. All files under `contracts/proposed/` require Contract Authority and owning-team approval.
2. `starter-code/backend-reference/*PROPOSED_DO_NOT_RUN.sql` is design reference only. It has no assigned migration number and must never be run directly.
3. Zeek is the mandatory v0.1 provider target. IPFIX is a recommended adapter. PCAP is accepted only through controlled Zeek replay for qualification.
4. Independent observations must retain source, sensor, time, quality, scope, and provenance. Endpoint identity requires an explicit correlation record.
5. Existing network routes and pages remain backward-compatible while central owners introduce independent persistence and stricter contracts.

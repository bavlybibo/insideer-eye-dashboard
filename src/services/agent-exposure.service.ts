import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { AgentControlPlaneError } from "@/services/agent-control-plane/errors";
import { createAgentControlPlaneId } from "@/services/agent-control-plane/shared";
import { assessInventoryWithNvdCisa, exposureProviderEnabled } from "@/services/soc/exposure-provider.service";
import type {
  AgentExposureSummary,
  AgentIdentity,
  ExposureAssessmentResponse,
  SoftwareInventorySnapshot,
} from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export async function ingestSoftwareInventory(
  identity: AgentIdentity,
  snapshot: SoftwareInventorySnapshot,
  correlationId: string,
): Promise<ExposureAssessmentResponse> {
  if (snapshot.deviceId !== identity.deviceId) {
    throw new AgentControlPlaneError("VALIDATION_FAILED", "Software inventory deviceId does not match the authenticated Agent identity.", 422);
  }

  const sql = getPostgresClient();
  const receivedAt = new Date().toISOString();
  const scope: EntityScope = { tenantId: identity.tenantId, organizationId: identity.organizationId, environmentId: identity.environmentId };
  await withRlsScope(sql, scope, (tx) => tx`
    insert into agent_software_inventory (
      tenant_id, organization_id, environment_id, agent_id, device_id,
      snapshot_id, observed_at, received_at, record
    ) values (
      ${identity.tenantId}, ${identity.organizationId}, ${identity.environmentId},
      ${identity.agentId}, ${identity.deviceId}, ${snapshot.snapshotId},
      ${snapshot.observedAt}, ${receivedAt}, ${tx.json(snapshot)}
    )
    on conflict (tenant_id, agent_id, snapshot_id) do nothing
  `);

  let providerError: string | undefined;
  let assessment: ExposureAssessmentResponse;
  if (exposureProviderEnabled()) {
    try {
      assessment = await assessInventoryWithNvdCisa(snapshot);
    } catch (error) {
      providerError = error instanceof Error ? error.message : "Exposure provider failed.";
      assessment = {
        schemaVersion: "software-exposure-v1",
        assessmentId: createAgentControlPlaneId("exposure"),
        inventorySnapshotId: snapshot.snapshotId,
        provider: "provider_unavailable",
        assessedAt: receivedAt,
        findings: [],
        matchedSoftwareCount: 0,
        unsupportedSoftwareCount: snapshot.items.length,
        endOfSupportSoftwareCount: snapshot.items.filter((item) => item.endOfSupportStatus && item.endOfSupportStatus !== "supported").length,
      };
    }
  } else {
    assessment = {
      schemaVersion: "software-exposure-v1",
      assessmentId: createAgentControlPlaneId("exposure"),
      inventorySnapshotId: snapshot.snapshotId,
      provider: "provider_not_configured",
      assessedAt: receivedAt,
      findings: [],
      matchedSoftwareCount: 0,
      unsupportedSoftwareCount: snapshot.items.length,
      endOfSupportSoftwareCount: snapshot.items.filter((item) => item.endOfSupportStatus && item.endOfSupportStatus !== "supported").length,
    };
  }

  await withRlsScope(sql, scope, (tx) => tx`
    insert into agent_exposure_assessments (
      tenant_id, organization_id, environment_id, agent_id, device_id,
      assessment_id, inventory_snapshot_id, provider, assessed_at, record
    ) values (
      ${identity.tenantId}, ${identity.organizationId}, ${identity.environmentId},
      ${identity.agentId}, ${identity.deviceId}, ${assessment.assessmentId},
      ${assessment.inventorySnapshotId}, ${assessment.provider}, ${assessment.assessedAt},
      ${tx.json(assessment)}
    )
    on conflict (tenant_id, agent_id, assessment_id) do nothing
  `);

  await auditAgentControlPlaneEvent({
    ...identity,
    type: "agent.software_inventory.received",
    actorId: identity.agentId,
    actorType: "collector",
    targetId: snapshot.snapshotId,
    correlationId,
    outcome: "success",
    details: {
      itemCount: snapshot.items.length,
      providerConfigured: exposureProviderEnabled(),
      provider: assessment.provider,
      providerError: providerError ?? null,
      assessmentId: assessment.assessmentId,
    },
  });

  return assessment;
}

export async function getAgentExposureSummary(scope: EntityScope, agentId: string): Promise<AgentExposureSummary> {
  const sql = getPostgresClient();
  const { inventoryRows, assessmentRows } = await withRlsScope(sql, scope, async (tx) => ({
    inventoryRows: await tx<{ record: SoftwareInventorySnapshot }[]>`
      select record from agent_software_inventory where agent_id = ${agentId}
      order by observed_at desc limit 1
    `,
    assessmentRows: await tx<{ record: ExposureAssessmentResponse }[]>`
      select record from agent_exposure_assessments where agent_id = ${agentId}
      order by assessed_at desc limit 1
    `,
  }));
  const inventory = inventoryRows[0]?.record;
  const assessment = assessmentRows[0]?.record;
  return {
    agentId,
    inventory,
    assessment,
    providerConfigured: Boolean(assessment && assessment.provider !== "provider_not_configured"),
    lastObservedAt: assessment?.assessedAt ?? inventory?.observedAt,
  };
}

export async function refreshAgentExposure(scope: EntityScope, agentId: string, forceRefresh = false) {
  const sql = getPostgresClient();
  const rows = await withRlsScope(sql, scope, (tx) => tx<{ device_id: string; record: SoftwareInventorySnapshot }[]>`
    select device_id, record from agent_software_inventory
    where agent_id=${agentId}
    order by observed_at desc
    limit 1
  `);
  const latest = rows[0];
  if (!latest) throw new Error("No software inventory snapshot is available for this Agent.");
  if (!exposureProviderEnabled()) throw new Error("EXPOSURE_PROVIDER_MODE must be set to nvd_cisa before provider refresh can run.");

  const assessment = await assessInventoryWithNvdCisa(latest.record, { forceRefresh });
  await withRlsScope(sql, scope, (tx) => tx`
    insert into agent_exposure_assessments (
      tenant_id, organization_id, environment_id, agent_id, device_id,
      assessment_id, inventory_snapshot_id, provider, assessed_at, record
    ) values (
      ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${agentId}, ${latest.device_id},
      ${assessment.assessmentId}, ${assessment.inventorySnapshotId}, ${assessment.provider},
      ${assessment.assessedAt}, ${tx.json(assessment)}
    )
    on conflict (tenant_id, agent_id, assessment_id) do nothing
  `);
  return assessment;
}

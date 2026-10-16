import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { auditAgentControlPlaneEvent } from "@/services/agent-control-plane/audit";
import { remediationProviderPosture } from "@/services/remediation/provider-auth";
import { recordRemediationActivity, remediationId } from "@/services/remediation/shared";
import type {
  PatchCatalogItem,
  RemediationCampaign,
  RemediationException,
  RemediationExceptionType,
  RemediationWave,
} from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

export type CreateCampaignInput = Pick<
  RemediationCampaign,
  "name" | "patchId" | "approvalRequired" | "rebootPolicy" | "retryPolicy" | "verificationPolicy"
> & {
  exposureObjectiveId?: string;
  dueAt?: string;
  maintenanceWindow?: { startAt: string; endAt: string };
};

export async function createRemediationCampaign(scope: EntityScope, actorId: string, input: CreateCampaignInput, correlationId: string) {
  const sql = getPostgresClient();
  const campaign = await withRlsScope(sql, scope, async (tx) => {
    const patchRows = await tx<{ record: PatchCatalogItem }[]>`
      select record from remediation_patch_catalog where id=${input.patchId} limit 1
    `;
    const patch = patchRows[0]?.record;
    if (!patch) throw new Error("Patch catalog record was not found.");
    if (patch.state !== "available") throw new Error("Only an available patch can start a remediation campaign.");
    if (input.exposureObjectiveId) {
      const objectiveRows = await tx<{ cve_id: string; state: string }[]>`
        select cve_id, state from exposure_remediation_objectives where id=${input.exposureObjectiveId} limit 1
      `;
      const objective = objectiveRows[0];
      if (!objective) throw new Error("Exposure remediation objective was not found.");
      if (["verified", "risk_accepted"].includes(objective.state)) throw new Error("A terminal exposure objective cannot start a new patch campaign.");
      if (!patch.cveIds.some((cve) => cve.toUpperCase() === objective.cve_id.toUpperCase())) {
        throw new Error("Patch catalog record does not cover the exposure objective CVE.");
      }
    }
    if (input.maintenanceWindow) {
      const start = new Date(input.maintenanceWindow.startAt).getTime();
      const end = new Date(input.maintenanceWindow.endAt).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end - start > 7 * 86400_000) {
        throw new Error("Maintenance window must be valid and no longer than seven days.");
      }
    }
    const now = new Date().toISOString();
    const provider = remediationProviderPosture();
    const next: RemediationCampaign = {
      ...scope,
      id: remediationId("campaign"),
      name: input.name,
      patchId: input.patchId,
      exposureObjectiveId: input.exposureObjectiveId,
      state: "draft",
      ownerId: actorId,
      dueAt: input.dueAt,
      maintenanceWindow: input.maintenanceWindow,
      approvalRequired: true,
      createdAt: now,
      updatedAt: now,
      version: 1,
      rebootPolicy: input.rebootPolicy,
      retryPolicy: input.retryPolicy,
      verificationPolicy: input.verificationPolicy,
      targetCount: 0,
      eligibleCount: 0,
      exceptionCount: 0,
      succeededCount: 0,
      failedCount: 0,
      executionProvider: provider.mode,
      providerState: provider.executionAvailable ? "ready" : "not_configured",
    };
    await tx`
      insert into remediation_campaigns (
        id, tenant_id, organization_id, environment_id, patch_id, exposure_objective_id, name, state, owner_id,
        approval_required, execution_provider, provider_state, version, due_at, maintenance_start_at, maintenance_end_at, created_at, updated_at, record
      ) values (
        ${next.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${next.patchId}, ${next.exposureObjectiveId ?? null},
        ${next.name}, ${next.state}, ${actorId}, ${next.approvalRequired}, ${next.executionProvider},
        ${next.providerState}, ${next.version}, ${next.dueAt ?? null}, ${next.maintenanceWindow?.startAt ?? null}, ${next.maintenanceWindow?.endAt ?? null}, ${now}, ${now}, ${tx.json(next)}
      )
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: next.id,
      eventType: "campaign.created",
      actorId,
      what: `Draft remediation campaign created for ${patch.productName} ${patch.targetVersion}.`,
      why: "Start a governed assessment before any endpoint execution is allowed.",
      evidence: { patchId: patch.id, sourceVerified: patch.trust.sourceVerified, provider: patch.provider },
    });
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...scope,
    type: "remediation.campaign.created",
    actorId,
    actorType: "user",
    targetId: campaign.id,
    correlationId,
    outcome: "success",
    details: { patchId: campaign.patchId, state: campaign.state },
  });
  return campaign;
}

export async function approveRemediationCampaign(scope: EntityScope, actorId: string, campaignId: string, expectedVersion: number, reason: string, correlationId: string) {
  const sql = getPostgresClient();
  const campaign = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before approving it.");
    if (current.state !== "awaiting_approval") throw new Error("Only a planned campaign awaiting approval can be approved.");
    const patchRows = await tx<{ record: PatchCatalogItem }[]>`select record from remediation_patch_catalog where id=${current.patchId} limit 1`;
    const patch = patchRows[0]?.record;
    if (!patch?.trust.sourceVerified) throw new Error("Patch source is not verified. Approval is blocked until catalog trust is established.");
    if (patch.trust.packageLocator && !patch.trust.sha256) throw new Error("Remote package execution requires SHA-256 pinning.");
    const now = new Date().toISOString();
    const next: RemediationCampaign = {
      ...current,
      state: "approved",
      approvedBy: actorId,
      approvedAt: now,
      version: current.version + 1,
      updatedAt: now,
    };
    await tx`
      update remediation_campaigns set state='approved', approved_by=${actorId}, approved_at=${now},
        version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${campaignId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: "campaign.approved",
      actorId,
      what: "Staged patch deployment approved.",
      why: reason,
      evidence: { patchId: current.patchId, targetCount: current.targetCount, approvedVersion: current.version },
    });
    return next;
  });
  await auditAgentControlPlaneEvent({
    ...scope,
    type: "remediation.campaign.approved",
    actorId,
    actorType: "user",
    targetId: campaignId,
    correlationId,
    outcome: "success",
    details: { version: campaign.version, targetCount: campaign.targetCount },
  });
  return campaign;
}

export async function setRemediationCampaignPaused(scope: EntityScope, actorId: string, campaignId: string, expectedVersion: number, paused: boolean, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before changing it.");
    if (paused && !["deploying", "verifying", "approved"].includes(current.state)) throw new Error("This campaign cannot be paused from its current state.");
    if (!paused && current.state !== "paused") throw new Error("Only a paused campaign can be resumed.");
    const now = new Date().toISOString();
    const state = paused ? "paused" as const : "deploying" as const;
    const next = { ...current, state, version: current.version + 1, updatedAt: now };
    await tx`update remediation_campaigns set state=${state}, version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${campaignId}`;
    const affectedWaves = await tx<{ id: string; record: RemediationWave }[]>`
      select id, record from remediation_campaign_waves where campaign_id=${campaignId} and state=${paused ? "running" : "paused"} for update
    `;
    for (const wave of affectedWaves) {
      const waveState = paused ? "paused" as const : "running" as const;
      await tx`update remediation_campaign_waves set state=${waveState}, record=${tx.json({ ...wave.record, state: waveState })} where id=${wave.id}`;
    }
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: paused ? "campaign.paused" : "campaign.resumed",
      actorId,
      what: paused ? "Campaign progression paused." : "Campaign progression resumed.",
      why: reason,
      evidence: { previousState: current.state },
    });
    return next;
  });
}

export async function cancelRemediationCampaign(scope: EntityScope, actorId: string, campaignId: string, expectedVersion: number, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before changing it.");
    if (["completed", "rolled_back", "cancelled"].includes(current.state)) throw new Error("This campaign is already terminal.");
    const activeAttempts = await tx<{ count: number }[]>`
      select count(*)::int as count from remediation_attempts
      where campaign_id=${campaignId} and state in ('submitted','installing','reboot_pending','verifying')
    `;
    if ((activeAttempts[0]?.count ?? 0) > 0) throw new Error("Active provider work exists. Pause and settle execution before cancellation.");
    const now = new Date().toISOString();
    const next = { ...current, state: "cancelled" as const, version: current.version + 1, updatedAt: now, completedAt: now };
    await tx`update remediation_campaigns set state='cancelled', version=${next.version}, updated_at=${now}, completed_at=${now}, record=${tx.json(next)} where id=${campaignId}`;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign", resourceId: campaignId, eventType: "campaign.cancelled", actorId,
      what: "Campaign cancelled before further execution.", why: reason, evidence: { previousState: current.state },
    });
    return next;
  });
}

export async function createRemediationException(scope: EntityScope, actorId: string, campaignId: string, input: {
  agentId: string;
  exceptionType: RemediationExceptionType;
  reason: string;
  expiresAt?: string;
  compensatingControl?: string;
}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const targetRows = await tx<{ device_id: string; state: string }[]>`
      select device_id, state from remediation_campaign_targets where campaign_id=${campaignId} and agent_id=${input.agentId} for update
    `;
    if (!targetRows[0]) throw new Error("Campaign target was not found.");
    if (["installing", "reboot_pending", "verifying", "succeeded"].includes(targetRows[0].state)) {
      throw new Error("An exception cannot rewrite an endpoint that is already executing or verified.");
    }
    const now = new Date().toISOString();
    const exception: RemediationException = {
      ...scope,
      id: remediationId("exception"),
      campaignId,
      agentId: input.agentId,
      exceptionType: input.exceptionType,
      reason: input.reason,
      createdBy: actorId,
      createdAt: now,
      expiresAt: input.expiresAt,
      compensatingControl: input.compensatingControl,
    };
    await tx`
      insert into remediation_exceptions (
        id, tenant_id, organization_id, environment_id, campaign_id, agent_id, exception_type,
        reason, compensating_control, created_by, created_at, expires_at, record
      ) values (
        ${exception.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${campaignId}, ${input.agentId},
        ${input.exceptionType}, ${input.reason}, ${input.compensatingControl ?? null}, ${actorId}, ${now}, ${input.expiresAt ?? null}, ${tx.json(exception)}
      )
    `;
    await tx`update remediation_campaign_targets set state='exception', record=record || ${tx.json({ state: "exception" })} where campaign_id=${campaignId} and agent_id=${input.agentId}`;
    const countRows = await tx<{ count: number }[]>`select count(*)::int as count from remediation_campaign_targets where campaign_id=${campaignId} and state='exception'`;
    const campaignRows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${campaignId} for update`;
    if (campaignRows[0]) {
      const current = campaignRows[0].record;
      const next = { ...current, exceptionCount: countRows[0]?.count ?? 0, version: current.version + 1, updatedAt: now };
      await tx`update remediation_campaigns set version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${campaignId}`;
    }
    await recordRemediationActivity(tx, scope, {
      resourceType: "exception",
      resourceId: exception.id,
      eventType: "campaign.exception.created",
      actorId,
      what: `${input.exceptionType} exception recorded for ${input.agentId}.`,
      why: input.reason,
      evidence: { campaignId, expiresAt: input.expiresAt ?? null, compensatingControl: input.compensatingControl ?? null },
    });
    return exception;
  });
}

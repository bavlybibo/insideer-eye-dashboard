import "server-only";

import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { toJsonValue } from "@/lib/json-value";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { createRemediationCampaign } from "@/services/remediation/remediation-campaign.service";
import { getCurrentExposureItem } from "@/services/exposure-remediation/workspace";
import type { ExposureControlState, ExposureRemediationObjective } from "@/types/exposure-remediation";
import type { RemediationCampaign } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

function objectiveId() {
  return `exprem_${randomUUID().replaceAll("-", "")}`;
}
function activityId() {
  return `expact_${randomUUID().replaceAll("-", "")}`;
}

async function recordActivity(
  tx: Sql,
  scope: EntityScope,
  input: {
    objectiveId: string;
    eventType: string;
    actorId: string;
    what: string;
    why: string;
    evidence?: Record<string, unknown>;
  },
) {
  await tx`
    insert into exposure_remediation_activity (
      id, tenant_id, organization_id, environment_id, objective_id, event_type, actor_id, what, why, evidence, occurred_at
    ) values (
      ${activityId()}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${input.objectiveId}, ${input.eventType},
      ${input.actorId}, ${input.what}, ${input.why}, ${tx.json(toJsonValue(input.evidence ?? {}))}, ${new Date().toISOString()}
    )
  `;
}

function validateMaintenanceWindow(window: { startAt: string; endAt: string } | undefined, dueAt: string) {
  if (!window) return;
  const start = new Date(window.startAt).getTime();
  const end = new Date(window.endAt).getTime();
  const due = new Date(dueAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end)
    throw new Error("Maintenance window start must be before end.");
  if (end - start > 7 * 86400_000) throw new Error("Maintenance window cannot exceed seven days.");
  if (end > due) throw new Error("Maintenance window must end by the remediation due date.");
}

async function assertOwner(tx: Sql, ownerId: string) {
  const rows = await tx<
    { id: string }[]
  >`select id from iam_users where id=${ownerId} and active=true and role in ('super_admin','it_admin','soc_analyst','it_operator') limit 1`;
  if (!rows[0]) throw new Error("Objective owner must be an active operational IAM identity in the same scope.");
}

export async function createExposureRemediationObjective(
  scope: EntityScope,
  actorId: string,
  input: {
    cveId: string;
    ownerId?: string;
    dueAt?: string;
    maintenanceWindow?: { startAt: string; endAt: string };
    reason: string;
  },
) {
  const cveId = input.cveId.toUpperCase();
  const current = await getCurrentExposureItem(scope, cveId);
  if (!current?.affectedEndpointCount)
    throw new Error("An exposure objective requires current applicable endpoint evidence.");
  const ownerId = input.ownerId ?? actorId;
  const dueAt = input.dueAt ?? new Date(Date.now() + current.priority.recommendedDueHours * 3600_000).toISOString();
  if (new Date(dueAt).getTime() <= Date.now()) throw new Error("Remediation due date must be in the future.");
  if (new Date(dueAt).getTime() > Date.now() + 366 * 86400_000)
    throw new Error("Remediation due date exceeds the one-year governance limit.");
  validateMaintenanceWindow(input.maintenanceWindow, dueAt);
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await assertOwner(tx, ownerId);
    const existing = await tx<
      { id: string }[]
    >`select id from exposure_remediation_objectives where cve_id=${cveId} limit 1`;
    if (existing[0])
      throw new Error("An active governance objective already exists for this CVE in the current scope.");
    const now = new Date().toISOString();
    const objective: ExposureRemediationObjective = {
      ...scope,
      id: objectiveId(),
      cveId,
      state: "open",
      ownerId,
      dueAt,
      maintenanceWindow: input.maintenanceWindow,
      controlState: "unknown",
      priorityScore: current.priority.score,
      initialAffectedAgentIds: current.affectedAgentIds,
      initialObservedAt: current.lastAssessedAt,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    await tx`
      insert into exposure_remediation_objectives (
        id, tenant_id, organization_id, environment_id, cve_id, state, owner_id, due_at,
        maintenance_start_at, maintenance_end_at, control_state, priority_score, version, created_at, updated_at, record
      ) values (
        ${objective.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${cveId}, ${objective.state}, ${ownerId}, ${dueAt},
        ${input.maintenanceWindow?.startAt ?? null}, ${input.maintenanceWindow?.endAt ?? null}, ${objective.controlState}, ${objective.priorityScore},
        1, ${now}, ${now}, ${tx.json(objective)}
      )
    `;
    await recordActivity(tx, scope, {
      objectiveId: objective.id,
      eventType: "objective.created",
      actorId,
      what: `Exposure remediation objective opened for ${cveId}.`,
      why: input.reason,
      evidence: {
        affectedEndpoints: current.affectedEndpointCount,
        criticalEndpoints: current.criticalEndpointCount,
        priorityScore: current.priority.score,
        kevStatus: current.kevStatus,
        epssProbability: current.epssProbability ?? null,
      },
    });
    return objective;
  });
}

export async function updateExposureRemediationObjective(
  scope: EntityScope,
  actorId: string,
  objectiveIdValue: string,
  input: {
    expectedVersion: number;
    ownerId: string;
    dueAt: string;
    maintenanceWindow?: { startAt: string; endAt: string };
    controlState: ExposureControlState;
    compensatingControl?: string;
    reason: string;
  },
) {
  if (new Date(input.dueAt).getTime() <= Date.now())
    throw new Error("Updated remediation due date must be in the future.");
  validateMaintenanceWindow(input.maintenanceWindow, input.dueAt);
  if (["partial", "strong"].includes(input.controlState) && !input.compensatingControl?.trim())
    throw new Error("Document the compensating control when controls are claimed present.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    await assertOwner(tx, input.ownerId);
    const rows = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Exposure remediation objective was not found.");
    if (current.version !== input.expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the objective before updating governance.");
    if (current.state === "verified") throw new Error("A verified objective is immutable until explicitly reopened.");
    const campaigns = await tx<
      { count: number }[]
    >`select count(*)::int as count from remediation_campaigns where exposure_objective_id=${objectiveIdValue} and state in ('approved','deploying','paused','verifying')`;
    const campaignActive = (campaigns[0]?.count ?? 0) > 0;
    const dueChanged = current.dueAt !== input.dueAt;
    const windowChanged =
      JSON.stringify(current.maintenanceWindow ?? null) !== JSON.stringify(input.maintenanceWindow ?? null);
    if (campaignActive && (dueChanged || windowChanged)) {
      throw new Error(
        "Due date and maintenance window are campaign governance snapshots and cannot change while a linked campaign is active.",
      );
    }
    const now = new Date().toISOString();
    const next: ExposureRemediationObjective = {
      ...current,
      ownerId: input.ownerId,
      dueAt: input.dueAt,
      maintenanceWindow: input.maintenanceWindow,
      controlState: input.controlState,
      compensatingControl: input.compensatingControl?.trim() || undefined,
      version: current.version + 1,
      updatedAt: now,
    };
    await tx`update exposure_remediation_objectives set owner_id=${next.ownerId}, due_at=${next.dueAt}, maintenance_start_at=${next.maintenanceWindow?.startAt ?? null}, maintenance_end_at=${next.maintenanceWindow?.endAt ?? null}, control_state=${next.controlState}, compensating_control=${next.compensatingControl ?? null}, version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${objectiveIdValue}`;
    await recordActivity(tx, scope, {
      objectiveId: objectiveIdValue,
      eventType: "objective.governance.updated",
      actorId,
      what: "Owner, due date, maintenance window or compensating-control posture updated.",
      why: input.reason,
      evidence: {
        ownerId: next.ownerId,
        dueAt: next.dueAt,
        maintenanceWindow: next.maintenanceWindow ?? null,
        controlState: next.controlState,
      },
    });
    return next;
  });
}

export async function setExposureObjectiveException(
  scope: EntityScope,
  actorId: string,
  objectiveIdValue: string,
  input: {
    expectedVersion: number;
    kind: "defer" | "risk_acceptance";
    until: string;
    compensatingControl?: string;
    reason: string;
  },
) {
  const until = new Date(input.until).getTime();
  if (until <= Date.now() || until > Date.now() + 90 * 86400_000)
    throw new Error("Exception expiry must be in the future and no more than 90 days away.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Exposure remediation objective was not found.");
    if (current.version !== input.expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the objective before recording an exception.");
    if (current.state === "verified")
      throw new Error("Verified exposure cannot be deferred or risk accepted without reopening it.");
    const active = await tx<
      { count: number }[]
    >`select count(*)::int as count from remediation_campaigns where exposure_objective_id=${objectiveIdValue} and state in ('approved','deploying','verifying')`;
    if ((active[0]?.count ?? 0) > 0)
      throw new Error("Pause or finish the linked deployment before recording an exposure exception.");
    if ((input.kind === "risk_acceptance" || current.priorityScore >= 85) && !input.compensatingControl?.trim())
      throw new Error("High-priority deferral/risk acceptance requires a documented compensating control.");
    const now = new Date().toISOString();
    const exceptionExpiresAt = new Date(until).toISOString();
    const next: ExposureRemediationObjective = {
      ...current,
      state: input.kind === "defer" ? "deferred" : "risk_accepted",
      exceptionReason: input.reason,
      exceptionExpiresAt,
      compensatingControl: input.compensatingControl?.trim() || current.compensatingControl,
      version: current.version + 1,
      updatedAt: now,
    };
    await tx`update exposure_remediation_objectives set state=${next.state}, compensating_control=${next.compensatingControl ?? null}, exception_reason=${input.reason}, exception_expires_at=${exceptionExpiresAt}, version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${objectiveIdValue}`;
    await recordActivity(tx, scope, {
      objectiveId: objectiveIdValue,
      eventType: `objective.${input.kind}`,
      actorId,
      what:
        input.kind === "defer"
          ? "Exposure remediation deferred with expiry."
          : "Residual exposure risk accepted with expiry.",
      why: input.reason,
      evidence: {
        until: next.exceptionExpiresAt,
        compensatingControl: next.compensatingControl ?? null,
        priorityScore: current.priorityScore,
      },
    });
    return next;
  });
}

export async function createCampaignForExposureObjective(
  scope: EntityScope,
  actorId: string,
  objectiveIdValue: string,
  input: { expectedVersion: number; patchId: string; reason: string },
  correlationId: string,
) {
  const sql = getPostgresClient();
  const objective = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} limit 1`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Exposure remediation objective was not found.");
    if (current.version !== input.expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the objective before creating a campaign.");
    if (["verified", "risk_accepted"].includes(current.state))
      throw new Error("A terminal objective cannot start a deployment campaign.");
    const existing = await tx<
      { count: number }[]
    >`select count(*)::int as count from remediation_campaigns where exposure_objective_id=${objectiveIdValue} and state not in ('cancelled','failed','rolled_back','completed')`;
    if ((existing[0]?.count ?? 0) > 0) throw new Error("This objective already has an active remediation campaign.");
    return current;
  });
  const campaign = await createRemediationCampaign(
    scope,
    actorId,
    {
      patchId: input.patchId,
      name: `${objective.cveId} remediation`,
      approvalRequired: true,
      exposureObjectiveId: objective.id,
      dueAt: objective.dueAt,
      maintenanceWindow: objective.maintenanceWindow,
      rebootPolicy: { mode: "notify_defer", graceMinutes: 30, deadlineHours: 24, allowOutsideActiveHours: false },
      retryPolicy: { maxAttempts: 3, backoffMinutes: 30 },
      verificationPolicy: {
        strategy: "inventory_version",
        timeoutMinutes: 120,
        minimumWaveSuccessPercent: 95,
        maximumWaveFailurePercent: 5,
      },
    },
    correlationId,
  );
  await withRlsScope(sql, scope, async (tx) =>
    recordActivity(tx, scope, {
      objectiveId: objective.id,
      eventType: "objective.campaign.created",
      actorId,
      what: `Governed patch campaign ${campaign.id} linked to ${objective.cveId}.`,
      why: input.reason,
      evidence: {
        campaignId: campaign.id,
        patchId: input.patchId,
        dueAt: campaign.dueAt ?? null,
        maintenanceWindow: campaign.maintenanceWindow ?? null,
      },
    }),
  );
  return campaign;
}

export async function verifyExposureRemediationObjective(
  scope: EntityScope,
  actorId: string,
  objectiveIdValue: string,
  expectedVersion: number,
  reason: string,
) {
  const sql = getPostgresClient();
  const objective = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} limit 1`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Exposure remediation objective was not found.");
    if (current.version !== expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the objective before verification.");
    return current;
  });
  const currentExposure = await getCurrentExposureItem(scope, objective.cveId);
  if ((currentExposure?.affectedEndpointCount ?? 0) > 0)
    throw new Error(
      `Verification failed: ${currentExposure!.affectedEndpointCount} endpoint(s) remain currently applicable to ${objective.cveId}.`,
    );
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<
      { record: RemediationCampaign }[]
    >`select record from remediation_campaigns where exposure_objective_id=${objectiveIdValue} order by updated_at desc limit 1`;
    const campaign = campaignRows[0]?.record;
    if (campaign && campaign.state !== "completed")
      throw new Error(
        "Linked remediation campaign must reach completed verification before the exposure objective can be verified.",
      );
    const verificationAfter = campaign?.completedAt ?? objective.createdAt;
    const ids = objective.initialAffectedAgentIds.length ? objective.initialAffectedAgentIds : ["__none__"];
    const freshRows = await tx<{ agent_id: string; assessed_at: string; provider: string }[]>`
      select distinct on (agent_id) agent_id, assessed_at, provider from agent_exposure_assessments
      where tenant_id=${scope.tenantId} and agent_id = any(${ids}) order by agent_id, assessed_at desc
    `;
    const fresh = new Map(freshRows.map((row) => [row.agent_id, row]));
    const missing = objective.initialAffectedAgentIds.filter((agentId) => {
      const row = fresh.get(agentId);
      return (
        !row ||
        new Date(row.assessed_at).getTime() <= new Date(verificationAfter).getTime() ||
        row.provider === "provider_not_configured"
      );
    });
    if (missing.length)
      throw new Error(
        `Verification requires fresh post-remediation exposure assessment for ${missing.length} originally affected endpoint(s).`,
      );
    const locked = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} for update`;
    if (locked[0]?.record.version !== expectedVersion)
      throw new Error("VERSION_CONFLICT: objective changed during verification.");
    const now = new Date().toISOString();
    const next: ExposureRemediationObjective = {
      ...objective,
      state: "verified",
      verifiedAt: now,
      version: objective.version + 1,
      updatedAt: now,
      exceptionReason: undefined,
      exceptionExpiresAt: undefined,
    };
    await tx`update exposure_remediation_objectives set state='verified', verified_at=${now}, exception_reason=null, exception_expires_at=null, version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${objectiveIdValue}`;
    await recordActivity(tx, scope, {
      objectiveId: objectiveIdValue,
      eventType: "objective.verified",
      actorId,
      what: `Exposure remediation verified for ${objective.cveId}.`,
      why: reason,
      evidence: {
        affectedEndpoints: 0,
        verificationAfter,
        freshAssessmentCount: freshRows.length,
        campaignId: campaign?.id ?? null,
      },
    });
    return next;
  });
}

export async function reopenExposureRemediationObjective(
  scope: EntityScope,
  actorId: string,
  objectiveIdValue: string,
  expectedVersion: number,
  reason: string,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<
      { record: ExposureRemediationObjective }[]
    >`select record from exposure_remediation_objectives where id=${objectiveIdValue} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Exposure remediation objective was not found.");
    if (current.version !== expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the objective before reopening.");
    if (!["verified", "deferred", "risk_accepted"].includes(current.state))
      throw new Error("Only a terminal or exception objective can be reopened.");
    const now = new Date().toISOString();
    const next: ExposureRemediationObjective = {
      ...current,
      state: "open",
      verifiedAt: undefined,
      exceptionReason: undefined,
      exceptionExpiresAt: undefined,
      version: current.version + 1,
      updatedAt: now,
    };
    await tx`update exposure_remediation_objectives set state='open', verified_at=null, exception_reason=null, exception_expires_at=null, version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${objectiveIdValue}`;
    await recordActivity(tx, scope, {
      objectiveId: objectiveIdValue,
      eventType: "objective.reopened",
      actorId,
      what: `Exposure remediation objective ${current.cveId} reopened.`,
      why: reason,
    });
    return next;
  });
}

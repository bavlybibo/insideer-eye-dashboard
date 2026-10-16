import "server-only";

import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { remediationProviderConfigured } from "@/services/remediation/provider-auth";
import { applyInventoryVersionVerification } from "@/services/remediation/remediation-verification";
import { recordRemediationActivity, remediationId, ringOrder } from "@/services/remediation/shared";
import type {
  PatchCatalogItem,
  RemediationAttemptRecord,
  RemediationCampaign,
  RemediationRingId,
  RemediationTarget,
  RemediationWave,
} from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

type WaveRow = {
  id: string;
  ring: RemediationRingId;
  wave_order: number;
  state: RemediationWave["state"];
  record: RemediationWave;
};
type TargetRow = {
  agent_id: string;
  state: RemediationTarget["state"];
  attempt_count: number;
  record: RemediationTarget;
};

async function queueAttempt(
  tx: Sql,
  scope: EntityScope,
  campaign: RemediationCampaign,
  target: RemediationTarget,
  waveId: string | undefined,
  actorId: string,
  operation: "install" | "rollback",
) {
  const now = new Date().toISOString();
  const attemptNumber = target.attemptCount + 1;
  const attempt: RemediationAttemptRecord = {
    id: remediationId("patchrun"),
    campaignId: campaign.id,
    agentId: target.agentId,
    waveId,
    attemptNumber,
    operation,
    state: "queued",
    provider: campaign.executionProvider,
    requestedBy: actorId,
    requestedAt: now,
  };
  await tx`
    insert into remediation_attempts (
      id, tenant_id, organization_id, environment_id, campaign_id, agent_id, wave_id,
      attempt_number, state, provider, requested_by, requested_at, record
    ) values (
      ${attempt.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${campaign.id},
      ${target.agentId}, ${waveId ?? null}, ${attemptNumber}, 'queued', ${campaign.executionProvider},
      ${actorId}, ${now}, ${tx.json(attempt)}
    )
  `;
  const nextTarget: RemediationTarget = {
    ...target,
    state: "queued",
    attemptCount: attemptNumber,
    lastAttemptAt: now,
    lastError: undefined,
  };
  await tx`
    update remediation_campaign_targets set state='queued', attempt_count=${attemptNumber}, last_attempt_at=${now},
      last_error=null, record=${tx.json(nextTarget)} where campaign_id=${campaign.id} and agent_id=${target.agentId}
  `;
  await tx`
    insert into remediation_provider_queue_index (
      id, work_kind, resource_id, tenant_id, organization_id, environment_id, state,
      available_at, lease_expires_at, created_at, updated_at
    ) values (
      ${remediationId("providerq")}, 'patch', ${attempt.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
      'queued', now(), null, now(), now()
    ) on conflict (work_kind, resource_id) do update set state='queued', available_at=now(),
      lease_owner_id=null, lease_token=null, lease_expires_at=null, updated_at=now()
  `;
  return attempt;
}

async function waveStats(tx: Sql, campaignId: string, ring: RemediationRingId) {
  const rows = await tx<{ state: RemediationTarget["state"]; count: number }[]>`
    select state, count(*)::int as count from remediation_campaign_targets
    where campaign_id=${campaignId} and ring=${ring}
    group by state
  `;
  const counts = Object.fromEntries(rows.map((row) => [row.state, row.count])) as Partial<
    Record<RemediationTarget["state"], number>
  >;
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const excluded = (counts.exception ?? 0) + (counts.excluded ?? 0);
  const denominator = Math.max(0, total - excluded);
  return {
    total,
    denominator,
    succeeded: counts.succeeded ?? 0,
    failed: counts.failed ?? 0,
    rolledBack: counts.rolled_back ?? 0,
    pending: denominator - (counts.succeeded ?? 0) - (counts.failed ?? 0) - (counts.rolled_back ?? 0),
  };
}

function assertMaintenanceWindow(campaign: RemediationCampaign) {
  if (!campaign.maintenanceWindow) return;
  const now = Date.now();
  const start = new Date(campaign.maintenanceWindow.startAt).getTime();
  const end = new Date(campaign.maintenanceWindow.endAt).getTime();
  if (now < start)
    throw new Error(
      `Deployment is outside the approved maintenance window; it opens at ${campaign.maintenanceWindow.startAt}.`,
    );
  if (now > end) throw new Error(`Deployment maintenance window closed at ${campaign.maintenanceWindow.endAt}.`);
}

function rolloutGate(campaign: RemediationCampaign, stats: Awaited<ReturnType<typeof waveStats>>) {
  if (!stats.denominator) return { pass: true, successPercent: 100, failurePercent: 0 };
  const successPercent = Math.round((stats.succeeded / stats.denominator) * 100);
  const failurePercent = Math.round((stats.failed / stats.denominator) * 100);
  return {
    pass:
      stats.pending === 0 &&
      successPercent >= campaign.verificationPolicy.minimumWaveSuccessPercent &&
      failurePercent <= campaign.verificationPolicy.maximumWaveFailurePercent,
    successPercent,
    failurePercent,
  };
}

export async function startNextRemediationWave(
  scope: EntityScope,
  actorId: string,
  campaignId: string,
  expectedVersion: number,
  reason: string,
) {
  if (!remediationProviderConfigured())
    throw new Error("Patch execution is blocked until a trusted remediation provider token is configured.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<
      { record: RemediationCampaign }[]
    >`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = campaignRows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the campaign before starting a wave.");
    if (!["approved", "deploying"].includes(current.state))
      throw new Error("Campaign must be approved and not paused before a new wave can start.");
    assertMaintenanceWindow(current);

    const waves = await tx<WaveRow[]>`
      select id, ring, wave_order, state, record from remediation_campaign_waves
      where campaign_id=${campaignId} order by wave_order asc for update
    `;
    let nextWave: WaveRow | undefined;
    for (const wave of waves) {
      const stats = await waveStats(tx, campaignId, wave.ring);
      if (!stats.total && wave.state === "planned") {
        const completed = { ...wave.record, state: "completed" as const, completedAt: new Date().toISOString() };
        await tx`update remediation_campaign_waves set state='completed', completed_at=${completed.completedAt}, record=${tx.json(completed)} where id=${wave.id}`;
        continue;
      }
      if (wave.state === "planned") {
        nextWave = wave;
        break;
      }
    }
    if (!nextWave) throw new Error("No remaining deployment wave is available.");

    if (nextWave.wave_order > 1) {
      const priorNonEmpty = [...waves]
        .reverse()
        .find((wave) => wave.wave_order < nextWave!.wave_order && wave.record.targetCount > 0);
      if (priorNonEmpty) {
        if (priorNonEmpty.state !== "completed") throw new Error("Previous non-empty wave is not verified complete.");
        const priorStats = await waveStats(tx, campaignId, priorNonEmpty.ring);
        const gate = rolloutGate(current, priorStats);
        if (!gate.pass)
          throw new Error(
            `Previous wave gate failed (${gate.successPercent}% success / ${gate.failurePercent}% failure).`,
          );
      }
    }

    const targets = await tx<TargetRow[]>`
      select agent_id, state, attempt_count, record from remediation_campaign_targets
      where campaign_id=${campaignId} and ring=${nextWave.ring} and state='eligible'
      order by risk_score desc, hostname asc
      for update
    `;
    if (!targets.length)
      throw new Error("This wave has no eligible targets after exceptions and prior execution state.");
    for (const target of targets)
      await queueAttempt(tx, scope, current, target.record, nextWave.id, actorId, "install");

    const now = new Date().toISOString();
    const waveRecord: RemediationWave = {
      ...nextWave.record,
      state: "running",
      targetCount: targets.length,
      succeededCount: 0,
      failedCount: 0,
      verificationPendingCount: targets.length,
      startedAt: now,
      completedAt: undefined,
    };
    await tx`update remediation_campaign_waves set state='running', started_at=${now}, completed_at=null, record=${tx.json(waveRecord)} where id=${nextWave.id}`;
    const startedAt = current.startedAt ?? now;
    const nextCampaign: RemediationCampaign = {
      ...current,
      state: "deploying",
      currentRing: nextWave.ring,
      startedAt,
      version: current.version + 1,
      updatedAt: now,
      providerState: "ready",
    };
    await tx`
      update remediation_campaigns set state='deploying', provider_state='ready', version=${nextCampaign.version},
        started_at=${startedAt}, updated_at=${now}, record=${tx.json(nextCampaign)} where id=${campaignId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "wave",
      resourceId: nextWave.id,
      eventType: "remediation.wave.queued",
      actorId,
      what: `${nextWave.ring} wave queued for ${targets.length} endpoints.`,
      why: reason,
      evidence: { campaignId, ring: nextWave.ring, targetCount: targets.length, provider: current.executionProvider },
    });
    return nextCampaign;
  });
}

export async function retryFailedRemediationTargets(
  scope: EntityScope,
  actorId: string,
  campaignId: string,
  expectedVersion: number,
  reason: string,
) {
  if (!remediationProviderConfigured()) throw new Error("Patch execution provider is not configured.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<
      { record: RemediationCampaign }[]
    >`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = campaignRows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before retrying.");
    assertMaintenanceWindow(current);
    if (current.state === "paused") throw new Error("Resume the campaign before retrying failed targets.");
    if (["completed", "rolled_back", "cancelled"].includes(current.state))
      throw new Error("A terminal campaign cannot retry endpoints.");
    if (!current.currentRing) throw new Error("No active remediation wave is available for retry.");
    const waveRows = await tx<
      WaveRow[]
    >`select id, ring, wave_order, state, record from remediation_campaign_waves where campaign_id=${campaignId} and ring=${current.currentRing} for update`;
    const wave = waveRows[0];
    if (!wave) throw new Error("Current remediation wave was not found.");
    const failed = await tx<TargetRow[]>`
      select agent_id, state, attempt_count, record from remediation_campaign_targets
      where campaign_id=${campaignId} and ring=${current.currentRing} and state='failed'
      order by hostname asc for update
    `;
    const retryable = failed.filter((target) => target.attempt_count < current.retryPolicy.maxAttempts);
    if (!retryable.length) throw new Error("No failed target remains within the retry budget.");
    for (const target of retryable) await queueAttempt(tx, scope, current, target.record, wave.id, actorId, "install");
    const now = new Date().toISOString();
    const next = { ...current, state: "deploying" as const, version: current.version + 1, updatedAt: now };
    await tx`update remediation_campaigns set state='deploying', version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${campaignId}`;
    await tx`update remediation_campaign_waves set state='running', record=${tx.json({ ...wave.record, state: "running", verificationPendingCount: retryable.length })} where id=${wave.id}`;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: "remediation.retry.queued",
      actorId,
      what: `${retryable.length} failed endpoints re-queued within the retry budget.`,
      why: reason,
      evidence: { ring: current.currentRing, maxAttempts: current.retryPolicy.maxAttempts },
    });
    return next;
  });
}

export async function queueRemediationRollback(
  scope: EntityScope,
  actorId: string,
  campaignId: string,
  expectedVersion: number,
  reason: string,
) {
  if (!remediationProviderConfigured()) throw new Error("Patch execution provider is not configured.");
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<
      { record: RemediationCampaign }[]
    >`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = campaignRows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before rollback.");
    const patchRows = await tx<
      { record: PatchCatalogItem }[]
    >`select record from remediation_patch_catalog where id=${current.patchId} limit 1`;
    const patch = patchRows[0]?.record;
    if (!patch?.rollbackSupported) throw new Error("The trusted patch catalog does not claim rollback support.");
    const targets = await tx<TargetRow[]>`
      select agent_id, state, attempt_count, record from remediation_campaign_targets
      where campaign_id=${campaignId} and state in ('succeeded','verifying','reboot_pending')
      order by hostname asc for update
    `;
    if (!targets.length) throw new Error("No installed target is eligible for rollback.");
    const waveRows = await tx<
      WaveRow[]
    >`select id, ring, wave_order, state, record from remediation_campaign_waves where campaign_id=${campaignId} order by wave_order desc limit 1`;
    const waveId = waveRows[0]?.id;
    for (const target of targets) await queueAttempt(tx, scope, current, target.record, waveId, actorId, "rollback");
    const now = new Date().toISOString();
    const next = { ...current, state: "deploying" as const, version: current.version + 1, updatedAt: now };
    await tx`update remediation_campaigns set state='deploying', version=${next.version}, updated_at=${now}, record=${tx.json(next)} where id=${campaignId}`;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: "remediation.rollback.queued",
      actorId,
      what: `Rollback queued for ${targets.length} installed endpoints.`,
      why: reason,
      evidence: { patchId: patch.id, rollbackSupported: true },
    });
    return next;
  });
}

export async function verifyRemediationCampaign(
  scope: EntityScope,
  actorId: string,
  campaignId: string,
  expectedVersion: number,
  reason: string,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<
      { record: RemediationCampaign }[]
    >`select record from remediation_campaigns where id=${campaignId} for update`;
    const current = campaignRows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion)
      throw new Error("VERSION_CONFLICT: refresh the campaign before verification.");
    if (!current.currentRing) throw new Error("Campaign has no wave to verify.");
    const patchRows = await tx<
      { record: PatchCatalogItem }[]
    >`select record from remediation_patch_catalog where id=${current.patchId} limit 1`;
    const patch = patchRows[0]?.record;
    if (!patch) throw new Error("Patch catalog record was not found.");

    const targets = await tx<TargetRow[]>`
      select agent_id, state, attempt_count, record from remediation_campaign_targets
      where campaign_id=${campaignId} and ring=${current.currentRing}
      order by hostname asc for update
    `;
    if (current.verificationPolicy.strategy === "inventory_version") {
      await applyInventoryVersionVerification(tx, scope, campaignId, patch, targets);
    }

    const stats = await waveStats(tx, campaignId, current.currentRing);
    const gate = rolloutGate(current, stats);
    const waveRows = await tx<
      WaveRow[]
    >`select id, ring, wave_order, state, record from remediation_campaign_waves where campaign_id=${campaignId} and ring=${current.currentRing} for update`;
    const wave = waveRows[0];
    const now = new Date().toISOString();
    const waveState: RemediationWave["state"] = stats.pending > 0 ? "verifying" : gate.pass ? "completed" : "failed";
    if (wave) {
      const waveRecord: RemediationWave = {
        ...wave.record,
        state: waveState,
        targetCount: stats.total,
        succeededCount: stats.succeeded,
        failedCount: stats.failed,
        verificationPendingCount: stats.pending,
        completedAt: stats.pending === 0 ? now : undefined,
      };
      await tx`update remediation_campaign_waves set state=${waveState}, completed_at=${waveRecord.completedAt ?? null}, record=${tx.json(waveRecord)} where id=${wave.id}`;
    }

    const overall = await tx<{ state: RemediationTarget["state"]; count: number }[]>`
      select state, count(*)::int as count from remediation_campaign_targets where campaign_id=${campaignId} group by state
    `;
    const overallCounts = Object.fromEntries(overall.map((row) => [row.state, row.count])) as Partial<
      Record<RemediationTarget["state"], number>
    >;
    const remaining =
      (overallCounts.eligible ?? 0) +
      (overallCounts.queued ?? 0) +
      (overallCounts.installing ?? 0) +
      (overallCounts.reboot_pending ?? 0) +
      (overallCounts.verifying ?? 0);
    const rolledBackCount = overallCounts.rolled_back ?? 0;
    const nonException = overall.reduce(
      (sum, row) => sum + (row.state === "exception" || row.state === "excluded" ? 0 : row.count),
      0,
    );
    let state: RemediationCampaign["state"] = stats.pending > 0 ? "verifying" : gate.pass ? "deploying" : "failed";
    let completedAt: string | undefined;
    if (rolledBackCount > 0 && rolledBackCount === nonException) {
      state = "rolled_back";
      completedAt = now;
    } else if (remaining === 0 && (overallCounts.failed ?? 0) === 0) {
      state = "completed";
      completedAt = now;
    }

    const next: RemediationCampaign = {
      ...current,
      state,
      succeededCount: overallCounts.succeeded ?? 0,
      failedCount: overallCounts.failed ?? 0,
      exceptionCount: overallCounts.exception ?? 0,
      version: current.version + 1,
      updatedAt: now,
      completedAt,
    };
    await tx`
      update remediation_campaigns set state=${state}, version=${next.version}, updated_at=${now}, completed_at=${completedAt ?? null},
        record=${tx.json(next)} where id=${campaignId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: "remediation.verification.checked",
      actorId,
      what: `${current.currentRing} verification evaluated: ${stats.succeeded} succeeded, ${stats.failed} failed, ${stats.pending} pending.`,
      why: reason,
      evidence: {
        strategy: current.verificationPolicy.strategy,
        successPercent: gate.successPercent,
        failurePercent: gate.failurePercent,
        state,
      },
    });
    return next;
  });
}

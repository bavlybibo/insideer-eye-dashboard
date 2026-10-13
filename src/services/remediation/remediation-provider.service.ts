import "server-only";

import { patchProviderReceiptTruth } from "@/domain/truth/execution-outcome";
import { getPostgresClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { DbLeaseCoordinator } from "@/repositories/postgres-insider-risk/db-lease-coordinator";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { providerIdentityAllowsScope, type RemediationProviderIdentity } from "@/services/remediation/provider-auth";
import { recordRemediationActivity } from "@/services/remediation/shared";
import type { SoftwareInventorySnapshot } from "@/types/agent-control-plane";
import type {
  EndpointPrivilegeRequest,
  PatchCatalogItem,
  RemediationAttemptRecord,
  RemediationCampaign,
  RemediationTarget,
} from "@/types/remediation";

export async function claimRemediationProviderWork(identity: RemediationProviderIdentity, limit = 25) {
  const routingSql = getPostgresSchedulerClient();
  const sql = getPostgresClient();
  const leases = new DbLeaseCoordinator(routingSql);
  const rows = await leases.claimRemediationProvider(identity, limit, 5 * 60_000);

  const work: unknown[] = [];
  for (const row of rows) {
    const scope = { tenantId: row.tenant_id, organizationId: row.organization_id, environmentId: row.environment_id };
    const item = await withRlsScope(sql, scope, async (tx) => {
      if (row.work_kind === "patch") {
        const attemptRows = await tx<{ record: RemediationAttemptRecord }[]>`select record from remediation_attempts where id=${row.resource_id} and state in ('queued','submitted') limit 1`;
        const attempt = attemptRows[0]?.record;
        if (!attempt) return null;
        const campaignRows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${attempt.campaignId} limit 1`;
        const campaign = campaignRows[0]?.record;
        if (!campaign) return null;
        if (campaign.state === "paused") return { deferred: true as const };
        if (campaign.state !== "deploying") return null;
        const patchRows = await tx<{ record: PatchCatalogItem }[]>`select record from remediation_patch_catalog where id=${campaign.patchId} limit 1`;
        const targetRows = await tx<{ record: RemediationTarget }[]>`select record from remediation_campaign_targets where campaign_id=${campaign.id} and agent_id=${attempt.agentId} limit 1`;
        const patch = patchRows[0]?.record;
        const target = targetRows[0]?.record;
        if (!patch || !target || !patch.trust.sourceVerified) return null;
        const submitted = { ...attempt, state: "submitted" };
        await tx`update remediation_attempts set state='submitted', record=${tx.json(submitted)} where id=${attempt.id}`;
        const nextTarget = { ...target, state: "installing" as const };
        await tx`update remediation_campaign_targets set state='installing', record=${tx.json(nextTarget)} where campaign_id=${campaign.id} and agent_id=${target.agentId}`;
        return {
          workId: row.id,
          kind: "patch" as const,
          attemptId: attempt.id,
          operation: attempt.operation,
          scope,
          campaignId: campaign.id,
          agentId: target.agentId,
          deviceId: target.deviceId,
          patch: {
            id: patch.id,
            source: patch.source,
            provider: patch.provider,
            providerPatchId: patch.providerPatchId,
            productId: patch.productId,
            productName: patch.productName,
            targetVersion: patch.targetVersion,
            rebootRequirement: patch.rebootRequirement,
            rollbackSupported: patch.rollbackSupported,
            trust: patch.trust,
          },
          rebootPolicy: campaign.rebootPolicy,
          verificationPolicy: campaign.verificationPolicy,
          requestedAt: attempt.requestedAt,
        };
      }
      const requestRows = await tx<{ record: Record<string, unknown> }[]>`select record from endpoint_privilege_requests where id=${row.resource_id} and state='approved' limit 1`;
      if (!requestRows[0]) return null;
      const request = requestRows[0].record as { id: string; policyId: string; agentId: string; deviceId: string; reason: string; requestedBy: string; requestedAt: string; expiresAt: string };
      const expiryRows = await tx<{ expired: boolean }[]>`select ${request.expiresAt}::timestamptz <= now() as expired`;
      if (expiryRows[0]?.expired ?? true) {
        const expired = { ...request, state: "expired", providerState: "policy_only" };
        await tx`update endpoint_privilege_requests set state='expired', provider_state='policy_only', record=${tx.json(expired)} where id=${request.id}`;
        await recordRemediationActivity(tx, scope, {
          resourceType: "privilege_request", resourceId: request.id, eventType: "privilege.request.expired_before_enforcement",
          actorId: "system:remediation-provider", what: "JIT elevation expired before endpoint enforcement.",
          why: "Expired elevation authority is never delivered to the endpoint provider.", evidence: { expiresAt: request.expiresAt },
        });
        return null;
      }
      const policyRows = await tx<{ record: Record<string, unknown> }[]>`select record from endpoint_privilege_policies where id=${request.policyId} and state='enabled' limit 1`;
      if (!policyRows[0]) return null;
      return { workId: row.id, kind: "privilege" as const, request, policy: policyRows[0].record, scope };
    });
    if (item && "deferred" in item) {
      await leases.deferRemediationProvider(row.id, identity.providerId, row.lease_token, 5 * 60_000);
    } else if (item) {
      work.push({ ...item, leaseToken: row.lease_token, leaseExpiresAt: row.lease_expires_at });
    } else {
      await leases.completeRemediationProvider(row.id, identity.providerId, row.lease_token);
    }
  }
  return { claimedAt: rows[0]?.claimed_at ?? null, work };
}


export async function renewRemediationProviderWork(identity: RemediationProviderIdentity, input: { workId: string; leaseToken: string; leaseMs?: number }) {
  const rows = await new DbLeaseCoordinator(getPostgresSchedulerClient()).renewRemediationProvider(
    input.workId,
    identity.providerId,
    input.leaseToken,
    input.leaseMs ?? 5 * 60_000,
  );
  if (!rows.length) throw new Error("Provider lease is expired, lost, or not owned by this provider identity.");
  return { workId: input.workId, leaseExpiresAt: rows[0].lease_expires_at };
}

export async function applyPatchProviderReceipt(identity: RemediationProviderIdentity, input: {
  workId: string;
  leaseToken: string;
  attemptId: string;
  state: "installed" | "reboot_pending" | "verified" | "failed" | "rolled_back";
  providerReference?: string;
  errorCode?: string;
  errorDetail?: string;
  observedAt: string;
}) {
  const routingSql = getPostgresSchedulerClient();
  const sql = getPostgresClient();
  const indexRows = await routingSql<{ tenant_id: string; organization_id: string; environment_id: string }[]>`
    select tenant_id, organization_id, environment_id from remediation_provider_queue_index
    where id=${input.workId} and work_kind='patch' and resource_id=${input.attemptId}
      and state='claimed' and lease_owner_id=${identity.providerId} and lease_token=${input.leaseToken}
      and lease_expires_at > now()
    limit 1
  `;
  const index = indexRows[0];
  if (!index) throw new Error("Patch provider work item was not found.");
  const scope = { tenantId: index.tenant_id, organizationId: index.organization_id, environmentId: index.environment_id };
  if (!providerIdentityAllowsScope(identity, scope, "patch")) throw new Error("Provider identity is not authorized for this patch scope.");
  const result = await withRlsScope(sql, scope, async (tx) => {
    const attemptRows = await tx<{ record: RemediationAttemptRecord }[]>`select record from remediation_attempts where id=${input.attemptId} for update`;
    const attempt = attemptRows[0]?.record;
    if (!attempt) throw new Error("Patch attempt was not found.");
    const campaignRows = await tx<{ record: RemediationCampaign }[]>`select record from remediation_campaigns where id=${attempt.campaignId} limit 1`;
    const campaign = campaignRows[0]?.record;
    if (!campaign) throw new Error("Campaign was not found.");
    const targetRows = await tx<{ record: RemediationTarget }[]>`select record from remediation_campaign_targets where campaign_id=${attempt.campaignId} and agent_id=${attempt.agentId} for update`;
    const target = targetRows[0]?.record;
    if (!target) throw new Error("Campaign target was not found.");

    const truth = patchProviderReceiptTruth(input.state);
    const providerReportedTerminal = truth.reportedTerminal;
    const targetState: RemediationTarget["state"] = truth.targetState;
    const attemptState = truth.attemptState;
    const nextAttempt = {
      ...attempt,
      state: attemptState,
      finishedAt: truth.finished ? input.observedAt : attempt.finishedAt,
      providerReference: input.providerReference,
      errorCode: input.errorCode,
      errorDetail: input.errorDetail,
    };
    const rebootRequired = input.state === "reboot_pending"
      ? true
      : input.state === "installed" || input.state === "verified"
        ? false
        : target.rebootRequired;
    const nextTarget: RemediationTarget = {
      ...target,
      state: targetState,
      rebootRequired,
      lastError: input.errorDetail,
      verifiedAt: target.verifiedAt,
    };
    await tx`
      update remediation_attempts set state=${attemptState}, provider_reference=${input.providerReference ?? null},
        finished_at=${truth.finished ? input.observedAt : null},
        error_code=${input.errorCode ?? null}, error_detail=${input.errorDetail ?? null}, record=${tx.json(nextAttempt)}
      where id=${input.attemptId}
    `;
    await tx`
      update remediation_campaign_targets set state=${targetState}, reboot_required=${rebootRequired},
        last_error=${input.errorDetail ?? null}, verified_at=${nextTarget.verifiedAt ?? null}, record=${tx.json(nextTarget)}
      where campaign_id=${attempt.campaignId} and agent_id=${attempt.agentId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "target", resourceId: `${attempt.campaignId}:${attempt.agentId}`, eventType: `provider.patch.${input.state}`,
      actorId: "system:remediation-provider", what: `Provider reported ${input.state} for attempt ${attempt.id}.`,
      why: input.errorDetail ?? (providerReportedTerminal
        ? "Provider reported terminal execution; independent target-state verification remains pending."
        : "Execution receipt received from the configured trusted provider."),
      evidence: { attemptId: attempt.id, providerReference: input.providerReference ?? null, operation: attempt.operation, reportedState: input.state, verificationState: providerReportedTerminal ? "pending" : null }, occurredAt: input.observedAt,
    });
    return { campaignId: attempt.campaignId, agentId: attempt.agentId, targetState };
  });
  const completed = await new DbLeaseCoordinator(routingSql).completeRemediationProvider(input.workId, identity.providerId, input.leaseToken);
  if (!completed.length) throw new Error("Patch provider lease was lost before receipt completion.");
  return result;
}

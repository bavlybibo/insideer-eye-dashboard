import "server-only";

import type { Sql } from "postgres";

import { remediationInventoryVerificationTruth } from "@/domain/truth/execution-outcome";
import type { SoftwareInventorySnapshot } from "@/types/agent-control-plane";
import type { PatchCatalogItem, RemediationTarget } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

type VerificationTargetRow = {
  agent_id: string;
  state: RemediationTarget["state"];
  record: RemediationTarget;
};

export async function applyInventoryVersionVerification(
  tx: Sql,
  scope: EntityScope,
  campaignId: string,
  patch: PatchCatalogItem,
  targets: VerificationTargetRow[],
) {
  const ids = targets.map((target) => target.agent_id);
  const inventoryRows = ids.length ? await tx<{
    agent_id: string;
    observed_at: string;
    record: SoftwareInventorySnapshot;
  }[]>`
    select distinct on (agent_id) agent_id, observed_at, record from agent_software_inventory
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and agent_id = any(${ids})
    order by agent_id, observed_at desc
  ` : [];
  const attemptRows = ids.length ? await tx<{
    agent_id: string;
    state: string;
    finished_at: string | null;
  }[]>`
    select distinct on (agent_id) agent_id, state, finished_at
    from remediation_attempts
    where campaign_id=${campaignId} and agent_id = any(${ids})
    order by agent_id, attempt_number desc
  ` : [];

  const inventory = new Map(inventoryRows.map((row) => [row.agent_id, row]));
  const boundaries = new Map(attemptRows.map((row) => [
    row.agent_id,
    row.finished_at && ["verifying", "succeeded", "reboot_pending"].includes(row.state)
      ? new Date(row.finished_at).toISOString()
      : undefined,
  ]));

  for (const targetRow of targets) {
    if (!["verifying", "reboot_pending"].includes(targetRow.state)) continue;
    const snapshot = inventory.get(targetRow.agent_id);
    const item = snapshot?.record.items.find((entry) => entry.softwareId === patch.productId);
    const truth = remediationInventoryVerificationTruth({
      verificationBoundary: boundaries.get(targetRow.agent_id),
      observedAt: snapshot?.observed_at ? new Date(snapshot.observed_at).toISOString() : undefined,
      observedVersion: item?.version,
      targetVersion: patch.targetVersion,
      rebootRequired: targetRow.record.rebootRequired,
    });
    const now = new Date().toISOString();
    const state: RemediationTarget["state"] = truth.verified
      ? "succeeded"
      : truth.reason === "reboot_pending" ? "reboot_pending" : "verifying";
    const nextTarget: RemediationTarget = {
      ...targetRow.record,
      state,
      verifiedAt: truth.verified ? now : undefined,
    };
    await tx`
      update remediation_campaign_targets set state=${nextTarget.state}, verified_at=${nextTarget.verifiedAt ?? null},
        record=${tx.json(nextTarget)} where campaign_id=${campaignId} and agent_id=${targetRow.agent_id}
    `;
  }
}

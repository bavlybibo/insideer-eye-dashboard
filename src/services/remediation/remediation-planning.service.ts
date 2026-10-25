import "server-only";

import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { recordRemediationActivity, remediationId, ringOrder, severityRisk, stableCohortScore, versionIsAffected } from "@/services/remediation/shared";
import type { ExposureAssessmentResponse, SoftwareInventorySnapshot } from "@/types/agent-control-plane";
import type { PatchCatalogItem, RemediationCampaign, RemediationRingId, RemediationTarget } from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

type FleetRow = {
  agent_id: string;
  device_id: string;
  hostname: string;
  inventory_record: SoftwareInventorySnapshot | null;
  exposure_record: ExposureAssessmentResponse | null;
  criticality: RemediationTarget["criticality"] | null;
};

type Candidate = Omit<RemediationTarget, "ring">;

function candidateRisk(patch: PatchCatalogItem, assessment: ExposureAssessmentResponse | null) {
  const related = (assessment?.findings ?? []).filter((finding) => finding.softwareId === patch.productId);
  const providerRisk = related.reduce((max, finding) => Math.max(max, finding.exposureScore), 0);
  return Math.max(severityRisk(patch.severity, patch.knownExploited), providerRisk);
}

function assignRings(campaignId: string, candidates: Candidate[]) {
  const protectedAssets = candidates.filter((item) => item.criticality === "tier0" || item.criticality === "tier1");
  const staged = candidates
    .filter((item) => item.criticality !== "tier0" && item.criticality !== "tier1")
    .sort((left, right) => stableCohortScore(campaignId, left.agentId) - stableCohortScore(campaignId, right.agentId));

  const assignment = new Map<string, RemediationRingId>();
  if (staged.length) {
    if (staged.length <= 3) {
      staged.forEach((item, index) => assignment.set(item.agentId, ringOrder[index] ?? "production"));
    } else {
      const canaryEnd = Math.max(1, Math.ceil(staged.length * 0.01));
      const pilotEnd = Math.min(staged.length - 2, Math.max(canaryEnd + 1, Math.ceil(staged.length * 0.10)));
      const broadEnd = Math.min(staged.length - 1, Math.max(pilotEnd + 1, Math.ceil(staged.length * 0.50)));
      staged.forEach((item, index) => {
        assignment.set(item.agentId, index < canaryEnd ? "canary" : index < pilotEnd ? "pilot" : index < broadEnd ? "broad" : "production");
      });
    }
  }
  protectedAssets.forEach((item) => assignment.set(item.agentId, "production"));
  return candidates.map((item) => ({ ...item, ring: assignment.get(item.agentId) ?? "production" }));
}

async function loadAffectedCandidates(tx: Sql, scope: EntityScope, campaignId: string, patch: PatchCatalogItem) {
  const rows = await tx<FleetRow[]>`
    select
      a.id as agent_id,
      a.device_id,
      a.hostname,
      inv.record as inventory_record,
      exp.record as exposure_record,
      crit.criticality
    from managed_agents a
    left join lateral (
      select i.record from agent_software_inventory i
      where i.tenant_id=a.tenant_id and i.agent_id=a.id
      order by i.observed_at desc limit 1
    ) inv on true
    left join lateral (
      select e.record from agent_exposure_assessments e
      where e.tenant_id=a.tenant_id and e.agent_id=a.id
      order by e.assessed_at desc limit 1
    ) exp on true
    left join soc_entity_criticality crit
      on crit.tenant_id=a.tenant_id
     and crit.organization_id=a.organization_id
     and crit.environment_id=a.environment_id
     and crit.entity_type='device'
     and crit.entity_id=a.device_id
    where a.tenant_id=${scope.tenantId}
      and a.organization_id=${scope.organizationId}
      and a.environment_id=${scope.environmentId}
    order by a.hostname asc
    limit 10000
  `;

  const candidates: Candidate[] = [];
  for (const row of rows) {
    const item = row.inventory_record?.items.find((software) => software.softwareId === patch.productId);
    if (!item || !versionIsAffected(patch, item.version)) continue;
    candidates.push({
      ...scope,
      campaignId,
      agentId: row.agent_id,
      deviceId: row.device_id,
      hostname: row.hostname,
      state: "eligible",
      currentVersion: item.version,
      targetVersion: patch.targetVersion,
      riskScore: candidateRisk(patch, row.exposure_record),
      criticality: row.criticality ?? "unclassified",
      applicability: "affected",
      attemptCount: 0,
      rebootRequired: patch.rebootRequirement === "required",
    });
  }
  return assignRings(campaignId, candidates);
}

export async function planRemediationCampaign(scope: EntityScope, actorId: string, campaignId: string, expectedVersion: number, reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<{ record: RemediationCampaign }[]>`
      select record from remediation_campaigns where id=${campaignId} for update
    `;
    const current = campaignRows[0]?.record;
    if (!current) throw new Error("Remediation campaign was not found.");
    if (current.version !== expectedVersion) throw new Error("VERSION_CONFLICT: refresh the campaign before changing it.");
    if (current.state !== "draft") throw new Error("Only a draft campaign can be planned.");

    const patchRows = await tx<{ record: PatchCatalogItem }[]>`
      select record from remediation_patch_catalog where id=${current.patchId} limit 1
    `;
    const patch = patchRows[0]?.record;
    if (!patch) throw new Error("Patch catalog record was not found.");
    if (patch.state !== "available") throw new Error("Only an available patch can be planned.");

    const targets = await loadAffectedCandidates(tx, scope, current.id, patch);
    if (!targets.length) {
      throw new Error("No endpoint is proven affected by exact software inventory and catalog applicability metadata. Campaign planning was not advanced.");
    }

    await tx`delete from remediation_campaign_targets where campaign_id=${campaignId}`;
    await tx`delete from remediation_campaign_waves where campaign_id=${campaignId}`;
    for (const target of targets) {
      await tx`
        insert into remediation_campaign_targets (
          tenant_id, organization_id, environment_id, campaign_id, agent_id, device_id, hostname,
          ring, state, current_version, target_version, risk_score, criticality, applicability,
          attempt_count, reboot_required, record
        ) values (
          ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${campaignId}, ${target.agentId},
          ${target.deviceId}, ${target.hostname}, ${target.ring}, ${target.state}, ${target.currentVersion ?? null},
          ${target.targetVersion}, ${target.riskScore}, ${target.criticality}, ${target.applicability},
          0, ${target.rebootRequired}, ${tx.json(target)}
        )
      `;
    }

    const now = new Date().toISOString();
    for (let index = 0; index < ringOrder.length; index += 1) {
      const ring = ringOrder[index]!;
      const targetCount = targets.filter((target) => target.ring === ring).length;
      const wave = {
        ...scope,
        id: remediationId("wave"),
        campaignId,
        ring,
        order: index + 1,
        state: "planned" as const,
        targetCount,
        succeededCount: 0,
        failedCount: 0,
        verificationPendingCount: 0,
      };
      await tx`
        insert into remediation_campaign_waves (
          id, tenant_id, organization_id, environment_id, campaign_id, ring, wave_order, state, record
        ) values (
          ${wave.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${campaignId},
          ${ring}, ${wave.order}, 'planned', ${tx.json(wave)}
        )
      `;
    }

    const next: RemediationCampaign = {
      ...current,
      state: "awaiting_approval",
      targetCount: targets.length,
      eligibleCount: targets.length,
      exceptionCount: 0,
      succeededCount: 0,
      failedCount: 0,
      currentRing: undefined,
      version: current.version + 1,
      updatedAt: now,
    };
    await tx`
      update remediation_campaigns set state='awaiting_approval', version=${next.version}, updated_at=${now}, record=${tx.json(next)}
      where id=${campaignId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "campaign",
      resourceId: campaignId,
      eventType: "campaign.planned",
      actorId,
      what: `${targets.length} affected endpoints were assigned to staged deployment rings.`,
      why: reason,
      evidence: {
        patchId: patch.id,
        canary: targets.filter((target) => target.ring === "canary").length,
        pilot: targets.filter((target) => target.ring === "pilot").length,
        broad: targets.filter((target) => target.ring === "broad").length,
        production: targets.filter((target) => target.ring === "production").length,
        protectedAssetsForcedToProduction: targets.filter((target) => ["tier0", "tier1"].includes(target.criticality)).length,
      },
    });
    return next;
  });
}

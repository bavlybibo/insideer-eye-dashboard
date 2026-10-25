import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { remediationProviderPosture } from "@/services/remediation/provider-auth";
import { remediationRingDefaults, type PatchCatalogItem, type RemediationCampaign, type RemediationTarget, type RemediationWave, type RemediationWorkspace } from "@/types/remediation";
import type { SoftwareInventorySnapshot } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export async function getRemediationWorkspace(scope: EntityScope): Promise<RemediationWorkspace> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const catalogRows = await tx<{ record: PatchCatalogItem }[]>`
      select record from remediation_patch_catalog order by release_at desc, product_name asc limit 500
    `;
    const campaignRows = await tx<{ record: RemediationCampaign }[]>`
      select record from remediation_campaigns order by updated_at desc limit 300
    `;
    const waveRows = await tx<{ campaign_id: string; record: RemediationWave }[]>`
      select campaign_id, record from remediation_campaign_waves order by campaign_id, wave_order
    `;
    const targetStateRows = await tx<{ campaign_id: string; state: RemediationTarget["state"]; count: number }[]>`
      select campaign_id, state, count(*)::int as count from remediation_campaign_targets group by campaign_id, state
    `;
    const inventoryRows = await tx<{ agent_id: string; record: SoftwareInventorySnapshot }[]>`
      select distinct on (agent_id) agent_id, record from agent_software_inventory
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
      order by agent_id, observed_at desc
    `;

    const catalog = catalogRows.map((row) => {
      const patch = row.record;
      const affectedEndpointCount = inventoryRows.filter(({ record }) => {
        const item = record.items.find((entry) => entry.softwareId === patch.productId);
        return Boolean(item && item.version !== patch.targetVersion && patch.affectedVersions.includes(item.version));
      }).length;
      return { ...patch, affectedEndpointCount };
    });

    const wavesByCampaign = new Map<string, RemediationWave[]>();
    for (const row of waveRows) wavesByCampaign.set(row.campaign_id, [...(wavesByCampaign.get(row.campaign_id) ?? []), row.record]);
    const countsByCampaign = new Map<string, Partial<Record<RemediationTarget["state"], number>>>();
    for (const row of targetStateRows) {
      const counts = countsByCampaign.get(row.campaign_id) ?? {};
      counts[row.state] = row.count;
      countsByCampaign.set(row.campaign_id, counts);
    }
    const campaigns = campaignRows.map(({ record }) => {
      const counts = countsByCampaign.get(record.id) ?? {};
      return {
        ...record,
        targetCount: Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0) || record.targetCount,
        exceptionCount: counts.exception ?? record.exceptionCount,
        succeededCount: counts.succeeded ?? record.succeededCount,
        failedCount: counts.failed ?? record.failedCount,
        waves: wavesByCampaign.get(record.id) ?? [],
      };
    });
    const provider = remediationProviderPosture();
    const affectedEndpoints = new Set<string>();
    for (const patch of catalog) if (patch.state === "available") {
      for (const { agent_id, record } of inventoryRows) {
        const item = record.items.find((entry) => entry.softwareId === patch.productId);
        if (item && item.version !== patch.targetVersion && patch.affectedVersions.includes(item.version)) affectedEndpoints.add(agent_id);
      }
    }
    const allCounts = [...countsByCampaign.values()];
    const verificationPending = allCounts.reduce((sum, counts) => sum + (counts.verifying ?? 0) + (counts.reboot_pending ?? 0), 0);
    const exceptions = allCounts.reduce((sum, counts) => sum + (counts.exception ?? 0), 0);
    const failedTargets = allCounts.reduce((sum, counts) => sum + (counts.failed ?? 0), 0);
    return {
      generatedAt: new Date().toISOString(),
      provider,
      summary: {
        catalogAvailable: catalog.filter((patch) => patch.state === "available").length,
        affectedEndpoints: affectedEndpoints.size,
        activeCampaigns: campaigns.filter((campaign) => !["completed", "rolled_back", "cancelled"].includes(campaign.state)).length,
        verificationPending,
        exceptions,
        failedTargets,
      },
      rings: Object.entries(remediationRingDefaults).map(([id, cumulativePercent]) => ({ id: id as keyof typeof remediationRingDefaults, cumulativePercent })),
      catalog,
      campaigns,
    };
  });
}

export async function getRemediationCampaigns(scope: EntityScope) {
  return (await getRemediationWorkspace(scope)).campaigns;
}

export async function getRemediationCampaignTargets(scope: EntityScope, campaignId: string, limit = 100, offset = 0) {
  const sql = getPostgresClient();
  const safeLimit = Math.max(1, Math.min(limit, 200));
  const safeOffset = Math.max(0, offset);
  return withRlsScope(sql, scope, async (tx) => {
    const campaignRows = await tx<{ id: string }[]>`select id from remediation_campaigns where id=${campaignId} limit 1`;
    if (!campaignRows[0]) throw new Error("Remediation campaign was not found.");
    const rows = await tx<{ record: RemediationTarget }[]>`
      select record from remediation_campaign_targets where campaign_id=${campaignId}
      order by risk_score desc, criticality asc, hostname asc limit ${safeLimit} offset ${safeOffset}
    `;
    const totalRows = await tx<{ count: number }[]>`select count(*)::int as count from remediation_campaign_targets where campaign_id=${campaignId}`;
    return { targets: rows.map((row) => row.record), total: totalRows[0]?.count ?? 0, limit: safeLimit, offset: safeOffset };
  });
}

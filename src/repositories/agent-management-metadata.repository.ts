import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type {
  AgentManagementMetadata,
  AgentManagementMetadataUpdate,
} from "@/types/agent-management-metadata";
import type { EntityScope } from "@/types/tenancy";

type MetadataRow = {
  tenant_id: string; organization_id: string; environment_id: string; agent_id: string;
  display_name: string | null; alias: string | null; asset_label: string | null; tags: string[];
  notes: string | null; business_owner: string | null; team: string | null; site_override: string | null;
  business_criticality: AgentManagementMetadata["businessCriticality"]; version: number;
  updated_by: string; update_reason: string; created_at: string; updated_at: string;
};

function mapRow(row: MetadataRow): AgentManagementMetadata {
  return {
    tenantId: row.tenant_id, organizationId: row.organization_id, environmentId: row.environment_id,
    agentId: row.agent_id, displayName: row.display_name ?? undefined, alias: row.alias ?? undefined,
    assetLabel: row.asset_label ?? undefined, tags: row.tags, notes: row.notes ?? undefined,
    businessOwner: row.business_owner ?? undefined, team: row.team ?? undefined,
    siteOverride: row.site_override ?? undefined, businessCriticality: row.business_criticality,
    version: Number(row.version), updatedBy: row.updated_by, updateReason: row.update_reason,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

export async function findAgentManagementMetadata(scope: EntityScope, agentId: string) {
  const rows = await withRlsScope(getPostgresClient(), scope, (sql) => sql<MetadataRow[]>`
    select * from agent_management_metadata
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
      and environment_id=${scope.environmentId} and agent_id=${agentId}
    limit 1
  `);
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function compareAndSetAgentManagementMetadata(
  scope: EntityScope,
  agentId: string,
  actorId: string,
  input: AgentManagementMetadataUpdate,
) {
  return withRlsScope(getPostgresClient(), scope, async (sql) => {
    const current = await sql<MetadataRow[]>`
      select * from agent_management_metadata
      where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId} and agent_id=${agentId}
      limit 1
    `;
    const before = current[0] ? mapRow(current[0]) : null;
    const now = new Date().toISOString();
    const rows = !before && input.expectedVersion === 0
      ? await sql<MetadataRow[]>`
          insert into agent_management_metadata (
            tenant_id,organization_id,environment_id,agent_id,display_name,alias,asset_label,tags,
            notes,business_owner,team,site_override,business_criticality,version,updated_by,
            update_reason,created_at,updated_at
          ) values (
            ${scope.tenantId},${scope.organizationId},${scope.environmentId},${agentId},
            ${input.displayName ?? null},${input.alias ?? null},${input.assetLabel ?? null},${sql.json(input.tags)},
            ${input.notes ?? null},${input.businessOwner ?? null},${input.team ?? null},${input.siteOverride ?? null},
            ${input.businessCriticality},1,${actorId},${input.updateReason},${now},${now}
          )
          on conflict do nothing returning *
        `
      : await sql<MetadataRow[]>`
          update agent_management_metadata set
            display_name=${input.displayName ?? null},alias=${input.alias ?? null},
            asset_label=${input.assetLabel ?? null},tags=${sql.json(input.tags)},notes=${input.notes ?? null},
            business_owner=${input.businessOwner ?? null},team=${input.team ?? null},
            site_override=${input.siteOverride ?? null},business_criticality=${input.businessCriticality},
            version=version+1,updated_by=${actorId},update_reason=${input.updateReason},updated_at=${now}
          where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
            and environment_id=${scope.environmentId} and agent_id=${agentId}
            and version=${input.expectedVersion}
          returning *
        `;
    return { before, after: rows[0] ? mapRow(rows[0]) : null };
  });
}

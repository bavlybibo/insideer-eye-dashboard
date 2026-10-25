import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { FilePolicy, FilePolicyMatch } from "@/types/file-policy";
import type { EntityScope } from "@/types/tenancy";

export async function listFilePolicyRecords(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: FilePolicy }[]>`
      select record from file_policies order by priority asc, updated_at desc limit 500
    `;
    return rows.map((row) => row.record);
  });
}

export async function getFilePolicyWorkspaceRecords(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const policyRows = await tx<{ record: FilePolicy }[]>`
      select record from file_policies order by priority asc, updated_at desc limit 500
    `;
    const matchRows = await tx<{ record: FilePolicyMatch }[]>`
      select record from file_policy_matches order by matched_at desc limit 500
    `;
    return {
      policies: policyRows.map((row) => row.record),
      matches: matchRows.map((row) => row.record),
    };
  });
}

export async function createFilePolicyRecord(record: FilePolicy) {
  const sql = getPostgresClient();
  return withRlsScope(sql, record, async (tx) => {
    await tx`
      insert into file_policies (
        id,tenant_id,organization_id,environment_id,name,state,mode,action,priority,revision,
        created_by,updated_by,created_at,updated_at,record
      ) values (
        ${record.id},${record.tenantId},${record.organizationId},${record.environmentId},${record.name},${record.state},
        ${record.mode},${record.action},${record.priority},${record.revision},${record.createdBy},${record.updatedBy},
        ${record.createdAt},${record.updatedAt},${tx.json(record)}
      )
    `;
    return record;
  });
}

export async function updateFilePolicyRevision(
  scope: EntityScope,
  policyId: string,
  expectedRevision: number | undefined,
  update: (current: FilePolicy) => FilePolicy,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: FilePolicy }[]>`select record from file_policies where id=${policyId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("File policy was not found.");
    if (expectedRevision !== current.revision) throw new Error("File policy changed; refresh before saving this revision.");
    const next = update(current);
    const updated = await tx`
      update file_policies set name=${next.name},state=${next.state},mode=${next.mode},action=${next.action},
        priority=${next.priority},revision=${next.revision},updated_by=${next.updatedBy},updated_at=${next.updatedAt},
        record=${tx.json(next)}
      where id=${policyId} and revision=${current.revision}
      returning id
    `;
    if (!updated.length) throw new Error("File policy revision conflict.");
    return next;
  });
}

export async function filePolicyMatchExists(scope: EntityScope, policyId: string, policyRevision: number, eventId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ found: boolean }[]>`
      select true found from file_policy_matches
      where policy_id=${policyId} and policy_revision=${policyRevision} and event_id=${eventId}
      limit 1
    `;
    return Boolean(rows[0]?.found);
  });
}

export async function createFilePolicyMatchRecord(match: FilePolicyMatch) {
  const sql = getPostgresClient();
  return withRlsScope(sql, match, async (tx) => {
    await tx`
      insert into file_policy_matches (
        id,tenant_id,organization_id,environment_id,policy_id,policy_revision,event_id,agent_id,device_id,
        action,action_state,command_id,truth_class,matched_at,record
      ) values (
        ${match.id},${match.tenantId},${match.organizationId},${match.environmentId},${match.policyId},${match.policyRevision},
        ${match.eventId},${match.agentId},${match.deviceId},${match.action},${match.actionState},${match.commandId ?? null},
        ${match.truthClass},${match.matchedAt},${tx.json(match)}
      ) on conflict (tenant_id,organization_id,environment_id,policy_id,policy_revision,event_id) do nothing
    `;
  });
}

export async function updateFilePolicyMatchByCommand(
  scope: EntityScope,
  commandId: string,
  update: (current: FilePolicyMatch) => FilePolicyMatch,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: FilePolicyMatch }[]>`
      select record from file_policy_matches where command_id=${commandId} for update
    `;
    const current = rows[0]?.record;
    if (!current) return;
    const next = update(current);
    await tx`
      update file_policy_matches set action_state=${next.actionState},record=${tx.json(next)}
      where id=${current.id}
    `;
  });
}

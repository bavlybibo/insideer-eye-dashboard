import type { Sql } from "postgres";

import { readRecord } from "@/repositories/postgres-agent/record";
import type { StoredAgentCredential } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export async function findCredentialByKeyId(sql: Sql, keyId: string) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_credentials where key_id = ${keyId} limit 1
  `;
  return readRecord<StoredAgentCredential>(rows[0]);
}

export async function getLatestCredentialForAgent(
  sql: Sql,
  scope: EntityScope,
  agentId: string,
) {
  const rows = await sql<{ record: unknown }[]>`
    select record from agent_credentials
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and agent_id = ${agentId}
    order by issued_at desc
    limit 1
  `;
  return readRecord<StoredAgentCredential>(rows[0]);
}

export async function updateCredentialUsage(sql: Sql, credentialId: string, usedAt: string) {
  // Patch the current row atomically: never copy an earlier record over a
  // concurrent revocation, and never extend expiry as a side effect of use.
  const rows = await sql<{ id: string }[]>`
    update agent_credentials
    set last_used_at = greatest(last_used_at, ${usedAt}::timestamptz),
        record = jsonb_set(record, '{lastUsedAt}', to_jsonb(greatest(last_used_at, ${usedAt}::timestamptz)), true)
    where id = ${credentialId} and revoked_at is null and expires_at > ${usedAt}::timestamptz
    returning id
  `;
  return rows.length === 1;
}

export async function revokeCredential(
  sql: Sql,
  scope: EntityScope,
  agentId: string,
  revokedAt: string,
) {
  const rows = await sql<{ id: string; record: unknown }[]>`
    select id, record from agent_credentials
    where tenant_id = ${scope.tenantId}
      and organization_id = ${scope.organizationId}
      and environment_id = ${scope.environmentId}
      and agent_id = ${agentId}
      and revoked_at is null
  `;

  await Promise.all(
    rows.map(async (row) => {
      const current = row.record as StoredAgentCredential;
      const next = { ...current, revokedAt };
      await sql`
        update agent_credentials set revoked_at = ${revokedAt}, record = ${sql.json(next)}
        where id = ${row.id}
      `;
    }),
  );
}


import "server-only";

import { createHash } from "node:crypto";
import type { Sql } from "postgres";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { normalizeEndpointUserKey, normalizeIamUsername, type EndpointIdentityLink } from "@/persistence/identity/identity-link";
import type { IamUser } from "@/types/iam";
import type { EntityScope } from "@/types/tenancy";
import type { DirectoryUser } from "@/types/user-management";

function identityLinkId(scope: EntityScope, endpointUserKey: string, deviceId: string) {
  const digest = createHash("sha256")
    .update(`${scope.tenantId}\0${scope.organizationId}\0${scope.environmentId}\0${endpointUserKey}\0${deviceId}`)
    .digest("hex").slice(0, 32);
  return `eil_${digest}`;
}

function mapLink(row: Record<string, unknown>): EndpointIdentityLink {
  return {
    endpointUserKey: String(row.endpoint_user_key), deviceId: String(row.device_id),
    agentId: row.agent_id ? String(row.agent_id) : undefined, iamUserId: row.iam_user_id ? String(row.iam_user_id) : undefined,
    state: String(row.state) as EndpointIdentityLink["state"], matchMethod: String(row.match_method) as EndpointIdentityLink["matchMethod"],
    confidence: Number(row.confidence ?? 0),
  };
}

async function loadLinksTx(tx: Sql, scope: EntityScope) {
  const rows = await tx<Record<string, unknown>[]>`
    select endpoint_user_key, device_id, agent_id, iam_user_id, state, match_method, confidence
    from endpoint_identity_links
    where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId} and environment_id=${scope.environmentId}
  `;
  return rows.map(mapLink);
}

async function persistObservationLinksTx(tx: Sql, scope: EntityScope, endpointUsers: DirectoryUser[], iamUsers: IamUser[], explicitLinks: EndpointIdentityLink[]) {
  const byNormalized = new Map<string, IamUser[]>();
  for (const user of iamUsers) {
    const key = normalizeIamUsername(user.userName);
    const list = byNormalized.get(key) ?? [];
    list.push(user); byNormalized.set(key, list);
  }
  const explicit = new Map(explicitLinks.filter((link) => link.matchMethod === "explicit").map((link) => [`${link.endpointUserKey}|${link.deviceId}`, link]));
  for (const endpoint of endpointUsers) {
    for (const device of endpoint.devices) {
      const key = `${endpoint.id}|${device.id}`;
      if (explicit.has(key)) continue;
      const normalized = normalizeEndpointUserKey(endpoint.id);
      const matches = normalized ? byNormalized.get(normalized) ?? [] : [];
      const match = matches.length === 1 ? matches[0] : undefined;
      const state = match ? "linked" : matches.length > 1 ? "review" : "unlinked";
      const method = match ? "exact_username" : "unmatched";
      const confidence = match ? 100 : matches.length > 1 ? 50 : 0;
      await tx`
        insert into endpoint_identity_links (
          id, tenant_id, organization_id, environment_id, endpoint_user_key, device_id, agent_id,
          iam_user_id, state, match_method, confidence, first_observed_at, last_observed_at
        ) values (
          ${identityLinkId(scope, endpoint.id, device.id)}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId},
          ${endpoint.id}, ${device.id}, ${device.agentId ?? null}, ${match?.id ?? null}, ${state}, ${method}, ${confidence}, now(), now()
        )
        on conflict (tenant_id, organization_id, environment_id, endpoint_user_key, device_id) do update set
          agent_id=excluded.agent_id,
          iam_user_id=case when endpoint_identity_links.match_method='explicit' then endpoint_identity_links.iam_user_id else excluded.iam_user_id end,
          state=case when endpoint_identity_links.match_method='explicit' then endpoint_identity_links.state else excluded.state end,
          match_method=case when endpoint_identity_links.match_method='explicit' then endpoint_identity_links.match_method else excluded.match_method end,
          confidence=case when endpoint_identity_links.match_method='explicit' then endpoint_identity_links.confidence else excluded.confidence end,
          last_observed_at=now()
      `;
    }
  }
}

export async function listIdentityLinks(scope: EntityScope) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, (tx) => loadLinksTx(tx, scope));
}

export async function reconcileIdentityLinks(scope: EntityScope, endpointUsers: DirectoryUser[], iamUsers: IamUser[]) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const existing = await loadLinksTx(tx, scope);
    await persistObservationLinksTx(tx, scope, endpointUsers, iamUsers, existing);
    return loadLinksTx(tx, scope);
  });
}

export async function persistExplicitIdentityLink(input: { scope: EntityScope; endpointUserKey: string; deviceId: string; iamUserId: string; actorId: string }) {
  const sql = getPostgresClient();
  return withRlsScope(sql, input.scope, async (tx) => {
    const existing = await loadLinksTx(tx, input.scope);
    const observed = existing.find((item) => item.endpointUserKey === input.endpointUserKey && item.deviceId === input.deviceId);
    if (!observed) throw new Error("Endpoint identity observation was not found for this device.");
    const rows = await tx<Record<string, unknown>[]>`
      insert into endpoint_identity_links (
        id, tenant_id, organization_id, environment_id, endpoint_user_key, device_id, agent_id,
        iam_user_id, state, match_method, confidence, linked_by, first_observed_at, last_observed_at, updated_at
      ) values (
        ${identityLinkId(input.scope, input.endpointUserKey, input.deviceId)}, ${input.scope.tenantId}, ${input.scope.organizationId}, ${input.scope.environmentId},
        ${input.endpointUserKey}, ${input.deviceId}, ${observed.agentId ?? null}, ${input.iamUserId}, 'linked', 'explicit', 100, ${input.actorId}, now(), now(), now()
      )
      on conflict (tenant_id, organization_id, environment_id, endpoint_user_key, device_id) do update set
        iam_user_id=excluded.iam_user_id, state='linked', match_method='explicit', confidence=100,
        linked_by=excluded.linked_by, last_observed_at=now(), updated_at=now()
      returning endpoint_user_key, device_id, agent_id, iam_user_id, state, match_method, confidence
    `;
    return mapLink(rows[0]);
  });
}

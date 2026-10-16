import "server-only";

import { randomUUID } from "node:crypto";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { IamVersionConflictError } from "@/services/iam/directory.service";
import type { IamGroup } from "@/types/iam";
import type { EntityScope } from "@/types/tenancy";

function id() {
  return `grp_${randomUUID().replaceAll("-", "")}`;
}

function rowToGroup(row: Record<string, unknown>, members: string[] = []): IamGroup {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
    externalId: row.external_id ? String(row.external_id) : undefined,
    displayName: String(row.display_name),
    source: String(row.source) as IamGroup["source"],
    ownership: String(row.ownership) as IamGroup["ownership"],
    state: String(row.state) as IamGroup["state"],
    providerId: row.provider_id ? String(row.provider_id) : undefined,
    version: Number(row.version),
    authzVersion: Number(row.authority_revision),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    members,
  };
}

export async function findIamGroupById(scope: EntityScope, groupId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<Record<string, unknown>[]>`
      select * from iam_groups where id=${groupId} and state='ACTIVE' limit 1
    `;
    if (!rows[0]) return null;
    const memberships = await tx<{ user_id: string }[]>`
      select user_id from iam_group_memberships where group_id=${groupId} order by user_id
    `;
    return rowToGroup(
      rows[0],
      memberships.map((membership) => membership.user_id),
    );
  });
}

export async function listIamGroups(scope: EntityScope, search?: string, startIndex = 1, count = 100) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const offset = Math.max(0, startIndex - 1);
    const term = search?.trim().toLowerCase();
    const rows = term
      ? await tx<Record<string, unknown>[]>`
          select * from iam_groups
          where state='ACTIVE' and (lower(display_name)=${term} or external_id=${search ?? ""})
          order by display_name limit ${count} offset ${offset}
        `
      : await tx<Record<string, unknown>[]>`
          select * from iam_groups where state='ACTIVE' order by display_name limit ${count} offset ${offset}
        `;
    const ids = rows.map((row) => String(row.id));
    const memberships = ids.length
      ? await tx<{ group_id: string; user_id: string }[]>`
          select group_id, user_id from iam_group_memberships where group_id in ${tx(ids)}
        `
      : [];
    const membersByGroup = new Map<string, string[]>();
    for (const membership of memberships) {
      membersByGroup.set(membership.group_id, [...(membersByGroup.get(membership.group_id) ?? []), membership.user_id]);
    }
    const totals = term
      ? await tx<{ count: number }[]>`
          select count(*)::int as count from iam_groups
          where state='ACTIVE' and (lower(display_name)=${term} or external_id=${search ?? ""})
        `
      : await tx<{ count: number }[]>`select count(*)::int as count from iam_groups where state='ACTIVE'`;
    return {
      groups: rows.map((row) => rowToGroup(row, membersByGroup.get(String(row.id)) ?? [])),
      totalResults: totals[0]?.count ?? 0,
    };
  });
}

type UpsertGroupInput = EntityScope & {
  id?: string;
  externalId?: string;
  displayName: string;
  members?: string[];
  expectedVersion?: number;
  providerId?: string;
};

export async function upsertIamGroup(input: UpsertGroupInput) {
  const sql = getPostgresClient();
  return withRlsScope(sql, input, async (tx) => {
    const found = input.id
      ? await tx<Record<string, unknown>[]>`select * from iam_groups where id=${input.id} limit 1`
      : input.externalId
        ? await tx<Record<string, unknown>[]>`
            select * from iam_groups where external_id=${input.externalId} limit 1
          `
        : await tx<Record<string, unknown>[]>`
            select * from iam_groups where lower(display_name)=lower(${input.displayName}) limit 1
          `;
    const existing = found[0];
    if (existing && input.expectedVersion !== undefined && Number(existing.version) !== input.expectedVersion) {
      throw new IamVersionConflictError();
    }
    if (existing?.external_id && input.externalId !== undefined && String(existing.external_id) !== input.externalId) {
      throw new Error("SCIM group externalId is immutable after creation.");
    }

    const groupId = existing ? String(existing.id) : (input.id ?? id());
    const externalId = input.externalId ?? (existing?.external_id ? String(existing.external_id) : null);
    const rows = await tx<Record<string, unknown>[]>`
      insert into iam_groups (
        id, tenant_id, organization_id, environment_id, external_id, display_name,
        source, ownership, state, provider_id
      ) values (
        ${groupId}, ${input.tenantId}, ${input.organizationId}, ${input.environmentId},
        ${externalId}, ${input.displayName.trim()}, 'SCIM', 'EXTERNAL', 'ACTIVE',
        ${input.providerId ?? null}
      )
      on conflict (id) do update set
        external_id=coalesce(iam_groups.external_id, excluded.external_id),
        display_name=excluded.display_name,
        source='SCIM',
        ownership='EXTERNAL',
        state='ACTIVE',
        provider_id=coalesce(excluded.provider_id, iam_groups.provider_id),
        tombstoned_at=null,
        version=iam_groups.version+1,
        updated_at=now()
      returning *
    `;

    let members = input.members;
    if (members) {
      members = [...new Set(members.filter(Boolean))];
      if (members.length) {
        const valid = await tx<{ id: string }[]>`
          select id from iam_users where id in ${tx(members)} and active=true
        `;
        const validIds = new Set(valid.map((row) => row.id));
        if (members.some((userId) => !validIds.has(userId))) {
          throw new Error("SCIM group contains unknown or inactive user members.");
        }
      }
      await tx`delete from iam_group_memberships where group_id=${groupId}`;
      for (const userId of members) {
        await tx`
          insert into iam_group_memberships (
            tenant_id, organization_id, environment_id, group_id, user_id,
            source, ownership
          ) values (
            ${input.tenantId}, ${input.organizationId}, ${input.environmentId},
            ${groupId}, ${userId}, 'SCIM', 'EXTERNAL'
          ) on conflict do nothing
        `;
      }
    } else {
      const existingMembers = await tx<{ user_id: string }[]>`
        select user_id from iam_group_memberships where group_id=${groupId} order by user_id
      `;
      members = existingMembers.map((membership) => membership.user_id);
    }
    return rowToGroup(rows[0], members);
  });
}

export async function deleteIamGroup(scope: EntityScope, groupId: string, expectedVersion?: number) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ version: number }[]>`
      select version::int as version from iam_groups where id=${groupId} limit 1 for update
    `;
    if (!rows[0]) return false;
    if (expectedVersion !== undefined && rows[0].version !== expectedVersion) {
      throw new IamVersionConflictError();
    }
    await tx`
      update iam_groups
      set state='TOMBSTONED', tombstoned_at=now(), version=version+1, updated_at=now()
      where id=${groupId}
    `;
    return true;
  });
}

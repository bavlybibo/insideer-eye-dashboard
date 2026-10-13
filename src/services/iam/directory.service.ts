import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { ROLE_LABELS } from "@/config/rbac";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { IamIdentitySource, IamUser } from "@/types/iam";
import type { EntityScope } from "@/types/tenancy";
import type { SessionUser, UserRole } from "@/types/user";

const ROLES = new Set<UserRole>([
  "super_admin",
  "it_admin",
  "soc_analyst",
  "it_operator",
  "employee",
]);

export class IamVersionConflictError extends Error {
  constructor() {
    super("The IAM resource changed since the supplied ETag was issued.");
    this.name = "IamVersionConflictError";
  }
}

function id(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/u)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 4)
      .toUpperCase() || "IE"
  );
}

function rowToUser(row: Record<string, unknown>): IamUser {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    organizationId: String(row.organization_id),
    environmentId: String(row.environment_id),
    externalId: row.external_id ? String(row.external_id) : undefined,
    userName: String(row.user_name),
    email: String(row.email),
    displayName: String(row.display_name),
    active: Boolean(row.active),
    role: String(row.role) as UserRole,
    department: String(row.department),
    source: String(row.source) as IamIdentitySource,
    oidcIssuer: row.oidc_issuer ? String(row.oidc_issuer) : undefined,
    oidcSubject: row.oidc_subject ? String(row.oidc_subject) : undefined,
    locale: row.locale ? String(row.locale) : undefined,
    timeZone: row.time_zone ? String(row.time_zone) : undefined,
    version: Number(row.version),
    authzVersion: Number(row.authz_version ?? 1),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(String(row.last_login_at)).toISOString() : undefined,
  };
}

export function iamUserToSessionUser(user: IamUser): SessionUser {
  return {
    id: user.id,
    name: user.displayName,
    email: user.email,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role],
    initials: initials(user.displayName),
    department: user.department,
    tenantId: user.tenantId,
    organizationId: user.organizationId,
    environmentId: user.environmentId,
    ...(user.locale ? { locale: user.locale } : {}),
    ...(user.timeZone ? { timeZone: user.timeZone } : {}),
  };
}

export async function findIamUserByOidc(scope: EntityScope, issuer: string, subject: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<Record<string, unknown>[]>`
      select * from iam_users
      where oidc_issuer=${issuer} and oidc_subject=${subject}
      limit 1
    `;
    return rows[0] ? rowToUser(rows[0]) : null;
  });
}

export async function findIamUserByTargetOidc(scope: EntityScope, issuer: string, subject: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<Record<string, unknown>[]>`
      select u.*
      from iam_identities i
      join iam_identity_providers ip
        on ip.tenant_id=i.tenant_id and ip.id=i.provider_id
      join iam_principals p
        on p.tenant_id=i.tenant_id and p.id=i.principal_id
      join iam_users u
        on u.tenant_id=p.tenant_id and u.id=p.compatibility_user_id
      where i.kind='OIDC' and i.state='ACTIVE'
        and ip.kind='OIDC' and ip.state='ACTIVE'
        and ip.issuer=${issuer} and i.issuer=${issuer} and i.subject=${subject}
        and p.kind='USER' and p.state='ACTIVE'
      limit 1
    `;
    return rows[0] ? rowToUser(rows[0]) : null;
  });
}

export async function findIamUserByEmail(scope: EntityScope, email: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<Record<string, unknown>[]>`
      select * from iam_users where lower(email)=lower(${email.trim()}) limit 1
    `;
    return rows[0] ? rowToUser(rows[0]) : null;
  });
}

export async function findIamUserById(scope: EntityScope, userId: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<Record<string, unknown>[]>`
      select * from iam_users where id=${userId} limit 1
    `;
    return rows[0] ? rowToUser(rows[0]) : null;
  });
}

export async function listIamUsers(
  scope: EntityScope,
  search?: string,
  startIndex = 1,
  count = 100,
) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const offset = Math.max(0, startIndex - 1);
    const term = search?.trim().toLowerCase();
    const rows = term
      ? await tx<Record<string, unknown>[]>`
          select * from iam_users
          where lower(user_name)=${term}
             or lower(email)=${term}
             or external_id=${search ?? ""}
          order by user_name
          limit ${count} offset ${offset}
        `
      : await tx<Record<string, unknown>[]>`
          select * from iam_users order by user_name limit ${count} offset ${offset}
        `;
    const totals = term
      ? await tx<{ count: number }[]>`
          select count(*)::int as count from iam_users
          where lower(user_name)=${term}
             or lower(email)=${term}
             or external_id=${search ?? ""}
        `
      : await tx<{ count: number }[]>`select count(*)::int as count from iam_users`;
    return { users: rows.map(rowToUser), totalResults: totals[0]?.count ?? 0 };
  });
}

type UpsertUserInput = EntityScope & {
  id?: string;
  externalId?: string;
  userName: string;
  email: string;
  displayName: string;
  active?: boolean;
  role?: UserRole;
  department?: string;
  source: IamIdentitySource;
  oidcIssuer?: string;
  oidcSubject?: string;
  locale?: string;
  timeZone?: string;
  markLogin?: boolean;
  expectedVersion?: number;
};

export async function upsertIamUser(input: UpsertUserInput) {
  const sql = getPostgresClient();
  const role = input.role && ROLES.has(input.role) ? input.role : "employee";
  return withRlsScope(sql, input, async (tx) => {
    const existingRows = input.oidcIssuer && input.oidcSubject
      ? await tx<Record<string, unknown>[]>`
          select * from iam_users
          where oidc_issuer=${input.oidcIssuer} and oidc_subject=${input.oidcSubject}
          limit 1
        `
      : input.externalId
        ? await tx<Record<string, unknown>[]>`
            select * from iam_users where external_id=${input.externalId} limit 1
          `
        : await tx<Record<string, unknown>[]>`
            select * from iam_users where lower(user_name)=lower(${input.userName}) limit 1
          `;

    const existing = existingRows[0];
    if (
      existing &&
      input.expectedVersion !== undefined &&
      Number(existing.version) !== input.expectedVersion
    ) {
      throw new IamVersionConflictError();
    }

    const userId = existing ? String(existing.id) : input.id ?? id("usr");
    const markLogin = Boolean(input.markLogin);
    const rows = await tx<Record<string, unknown>[]>`
      insert into iam_users (
        id, tenant_id, organization_id, environment_id,
        external_id, user_name, email, display_name, active, role,
        department, source, oidc_issuer, oidc_subject, locale, time_zone,
        last_login_at, authz_version
      ) values (
        ${userId}, ${input.tenantId}, ${input.organizationId}, ${input.environmentId},
        ${input.externalId ?? null}, ${input.userName.trim()},
        ${input.email.trim().toLowerCase()}, ${input.displayName.trim()},
        ${input.active ?? true}, ${role}, ${input.department?.trim() || "Unassigned"},
        ${input.source}, ${input.oidcIssuer ?? null}, ${input.oidcSubject ?? null},
        ${input.locale ?? null}, ${input.timeZone ?? null},
        case when ${markLogin} then now() else null end,
        1
      )
      on conflict (id) do update set
        external_id=excluded.external_id,
        user_name=excluded.user_name,
        email=excluded.email,
        display_name=excluded.display_name,
        active=excluded.active,
        role=excluded.role,
        department=excluded.department,
        source=excluded.source,
        oidc_issuer=coalesce(excluded.oidc_issuer, iam_users.oidc_issuer),
        oidc_subject=coalesce(excluded.oidc_subject, iam_users.oidc_subject),
        locale=excluded.locale,
        time_zone=excluded.time_zone,
        last_login_at=case when ${markLogin} then now() else iam_users.last_login_at end,
        authz_version=case
          when iam_users.active is distinct from excluded.active
            or iam_users.role is distinct from excluded.role
          then iam_users.authz_version+1
          else iam_users.authz_version
        end,
        version=iam_users.version+1,
        updated_at=now()
      returning *
    `;

    const authorizationChanged = Boolean(existing) && (
      Boolean(existing.active) !== Boolean(rows[0].active)
      || String(existing.role) !== String(rows[0].role)
    );
    if (authorizationChanged) {
      const revokedAt = new Date().toISOString();
      const reason = Boolean(rows[0].active) ? "iam_authorization_changed" : "iam_identity_deactivated";
      await tx`
        update auth_sessions
        set revoked_at=${revokedAt},
            revoked_by='system:iam',
            revocation_reason=${reason},
            record=jsonb_set(
              jsonb_set(
                jsonb_set(record, '{revokedAt}', to_jsonb(${revokedAt}::text), true),
                '{revokedBy}', to_jsonb('system:iam'::text), true
              ),
              '{revocationReason}', to_jsonb(${reason}::text), true
            )
        where user_id=${userId} and revoked_at is null
      `;
    }
    return rowToUser(rows[0]);
  });
}

export type UserPatch = Partial<
  Pick<
    IamUser,
    | "externalId"
    | "userName"
    | "email"
    | "displayName"
    | "active"
    | "role"
    | "department"
    | "locale"
    | "timeZone"
  >
>;

export async function replaceIamUser(
  scope: EntityScope,
  userId: string,
  patch: UserPatch,
  expectedVersion?: number,
) {
  const current = await findIamUserById(scope, userId);
  if (!current) return null;
  if (expectedVersion !== undefined && current.version !== expectedVersion) {
    throw new IamVersionConflictError();
  }
  return upsertIamUser({
    ...scope,
    id: current.id,
    source: current.source,
    oidcIssuer: current.oidcIssuer,
    oidcSubject: current.oidcSubject,
    externalId: patch.externalId ?? current.externalId,
    userName: patch.userName ?? current.userName,
    email: patch.email ?? current.email,
    displayName: patch.displayName ?? current.displayName,
    active: patch.active ?? current.active,
    role: patch.role ?? current.role,
    department: patch.department ?? current.department,
    locale: patch.locale ?? current.locale,
    timeZone: patch.timeZone ?? current.timeZone,
    expectedVersion,
  });
}

export function fingerprintIdentity(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 20);
}

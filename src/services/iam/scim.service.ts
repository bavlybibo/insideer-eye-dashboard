import "server-only";

import {
  IamVersionConflictError,
  findIamUserById,
  listIamUsers,
  replaceIamUser,
  upsertIamUser,
  type UserPatch,
} from "@/services/iam/directory.service";
import {
  deleteIamGroup,
  findIamGroupById,
  listIamGroups,
  upsertIamGroup,
} from "@/services/iam/group-directory.service";
import { scimUserMemberValues } from "@/services/iam/scim-core";
import type { IamGroup, IamUser } from "@/types/iam";
import type { EntityScope } from "@/types/tenancy";
import type { UserRole } from "@/types/user";

export const USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
export const ENTERPRISE_USER_SCHEMA = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
export const GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
export const LIST_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
export const PATCH_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

const roles = new Set<UserRole>(["super_admin", "it_admin", "soc_analyst", "it_operator", "employee"]);

export class ScimFilterError extends Error {
  constructor() {
    super("The supplied SCIM filter is not supported.");
    this.name = "ScimFilterError";
  }
}

export function etag(version: number) {
  return `W/"${version}"`;
}

export function scimUser(user: IamUser, base: string) {
  return {
    schemas: [USER_SCHEMA, ENTERPRISE_USER_SCHEMA],
    id: user.id,
    externalId: user.externalId,
    userName: user.userName,
    active: user.active,
    displayName: user.displayName,
    name: { formatted: user.displayName },
    emails: [{ value: user.email, primary: true, type: "work" }],
    roles: [{ value: user.role, primary: true }],
    [ENTERPRISE_USER_SCHEMA]: { department: user.department },
    meta: {
      resourceType: "User",
      created: user.createdAt,
      lastModified: user.updatedAt,
      version: etag(user.version),
      location: `${base}/Users/${user.id}`,
    },
  };
}

export function scimGroup(group: IamGroup, base: string) {
  return {
    schemas: [GROUP_SCHEMA],
    id: group.id,
    externalId: group.externalId,
    displayName: group.displayName,
    members: group.members.map((value) => ({ value, $ref: `${base}/Users/${value}` })),
    meta: {
      resourceType: "Group",
      created: group.createdAt,
      lastModified: group.updatedAt,
      version: etag(group.version),
      location: `${base}/Groups/${group.id}`,
    },
  };
}

function roleOf(input: unknown): UserRole {
  const source = input as { roles?: Array<{ value?: unknown }> } | null;
  const candidate = String(source?.roles?.[0]?.value ?? "");
  return roles.has(candidate as UserRole) ? (candidate as UserRole) : "employee";
}

function departmentOf(input: unknown) {
  const source = input as Record<string, unknown> | null;
  const extension = source?.[ENTERPRISE_USER_SCHEMA] as { department?: unknown } | undefined;
  return String(extension?.department ?? source?.department ?? "Unassigned");
}

function emailOf(input: unknown) {
  const source = input as {
    emails?: Array<{ value?: unknown; primary?: boolean }>;
    userName?: unknown;
  } | null;
  const preferred = source?.emails?.find((email) => email.primary) ?? source?.emails?.[0];
  return String(preferred?.value ?? source?.userName ?? "")
    .trim()
    .toLowerCase();
}

function userInput(input: unknown) {
  const source = (input ?? {}) as Record<string, unknown>;
  const email = emailOf(source);
  const name = source.name as { formatted?: unknown } | undefined;
  const userName = String(source.userName || email).trim();
  if (!userName || !email) throw new Error("SCIM userName and email are required.");
  return {
    externalId: source.externalId ? String(source.externalId) : undefined,
    userName,
    email,
    displayName: String(source.displayName || name?.formatted || userName).trim(),
    active: source.active !== false,
    role: roleOf(source),
    department: departmentOf(source),
  };
}

export async function createUser(scope: EntityScope, input: unknown) {
  return upsertIamUser({ ...scope, ...userInput(input), source: "scim" });
}

export async function replaceUser(scope: EntityScope, id: string, input: unknown, expectedVersion?: number) {
  return replaceIamUser(scope, id, userInput(input), expectedVersion);
}

export async function patchUser(scope: EntityScope, id: string, input: unknown, expectedVersion?: number) {
  const user = await findIamUserById(scope, id);
  if (!user) return null;
  if (expectedVersion !== undefined && user.version !== expectedVersion) {
    throw new IamVersionConflictError();
  }

  const document = input as {
    Operations?: Array<{ op?: string; path?: string; value?: unknown }>;
  } | null;
  const patch: UserPatch = {};
  for (const operation of document?.Operations ?? []) {
    const op = String(operation.op || "").toLowerCase();
    if (!["add", "replace", "remove"].includes(op)) continue;
    const path = String(operation.path || "").toLowerCase();
    const value = operation.value;
    if (path === "active") patch.active = op === "remove" ? false : Boolean(value);
    else if (path === "displayname") patch.displayName = op === "remove" ? user.userName : String(value);
    else if (path === "username") patch.userName = String(value);
    else if (path === "externalid") patch.externalId = op === "remove" ? undefined : String(value);
    else if (path.includes("department")) patch.department = op === "remove" ? "Unassigned" : String(value);
    else if (path.startsWith("roles")) {
      const roleValue = Array.isArray(value)
        ? (value[0] as { value?: unknown } | undefined)?.value
        : ((value as { value?: unknown } | null)?.value ?? value);
      const candidate = String(roleValue ?? "") as UserRole;
      if (roles.has(candidate)) patch.role = candidate;
    } else if (path.startsWith("emails")) {
      const emailValue = Array.isArray(value)
        ? (value[0] as { value?: unknown } | undefined)?.value
        : ((value as { value?: unknown } | null)?.value ?? value);
      if (emailValue) patch.email = String(emailValue).toLowerCase();
    } else if (!path && value && typeof value === "object") {
      Object.assign(patch, userInput({ ...user, ...(value as object) }));
    }
  }
  return replaceIamUser(scope, id, patch, expectedVersion);
}

function exactFilter(filter: string | null, pattern: RegExp) {
  if (!filter) return undefined;
  const match = pattern.exec(filter.trim());
  if (!match) throw new ScimFilterError();
  return match[1];
}

export function queryUsers(scope: EntityScope, filter: string | null, startIndex: number, count: number) {
  const search = exactFilter(filter, /^(?:userName|externalId|emails\.value)\s+eq\s+"([^"]+)"$/iu);
  return listIamUsers(scope, search, startIndex, count);
}

export function queryGroups(scope: EntityScope, filter: string | null, startIndex: number, count: number) {
  const search = exactFilter(filter, /^(?:displayName|externalId)\s+eq\s+"([^"]+)"$/iu);
  return listIamGroups(scope, search, startIndex, count);
}

function groupInput(input: unknown) {
  const source = (input ?? {}) as Record<string, unknown>;
  const displayName = String(source.displayName ?? "").trim();
  if (!displayName) throw new Error("SCIM group displayName is required.");
  const members = scimUserMemberValues(source.members);
  return {
    externalId: source.externalId ? String(source.externalId) : undefined,
    displayName,
    members,
  };
}

export function createOrReplaceGroup(scope: EntityScope, input: unknown, id?: string, expectedVersion?: number) {
  return upsertIamGroup({ ...scope, id, ...groupInput(input), expectedVersion });
}

export async function patchGroup(scope: EntityScope, id: string, input: unknown, expectedVersion?: number) {
  const current = await findIamGroupById(scope, id);
  if (!current) return null;
  if (expectedVersion !== undefined && current.version !== expectedVersion) {
    throw new IamVersionConflictError();
  }

  const document = input as {
    Operations?: Array<{ op?: string; path?: string; value?: unknown }>;
  } | null;
  let displayName = current.displayName;
  let members = [...current.members];
  for (const operation of document?.Operations ?? []) {
    const path = String(operation.path ?? "");
    const lowered = path.toLowerCase();
    const op = String(operation.op ?? "").toLowerCase();
    if (lowered === "displayname" && operation.value) {
      displayName = String(operation.value);
      continue;
    }
    const filteredMember = /^members\[value\s+eq\s+"([^"]+)"\]$/iu.exec(path)?.[1];
    if (filteredMember && op === "remove") {
      members = members.filter((member) => member !== filteredMember);
      continue;
    }
    if (!lowered.startsWith("members")) continue;
    if (op === "remove") {
      members = [];
      continue;
    }
    const incoming = scimUserMemberValues(operation.value);
    members = op === "add" ? [...new Set([...members, ...incoming])] : [...new Set(incoming)];
  }

  return upsertIamGroup({
    ...scope,
    id,
    externalId: current.externalId,
    displayName,
    members,
    expectedVersion,
  });
}

export { deleteIamGroup, findIamGroupById, IamVersionConflictError };

import "server-only";

import { ROLE_LABELS } from "@/config/rbac";
import { listIdentityLinks, persistExplicitIdentityLink, reconcileIdentityLinks } from "@/repositories/identity-link.repository";
import { buildEndpointUsers } from "@/services/endpoint-intelligence.users";
import { findIamUserById, listIamUsers } from "@/services/iam/directory.service";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";
import type { EndpointSnapshot } from "@/services/endpoint-intelligence.service";
import type { IamUser } from "@/types/iam";
import type { EntityScope } from "@/types/tenancy";
import type { DirectoryUser, IdentityContext } from "@/types/user-management";

import { normalizeEndpointUserKey, type EndpointIdentityLink } from "@/services/identity-link.shared";
export { normalizeEndpointUserKey } from "@/services/identity-link.shared";

function initials(name: string) {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "ID";
}

function iamBase(user: IamUser): DirectoryUser {
  const timestamp = user.lastLoginAt ?? user.updatedAt ?? user.createdAt;
  const status = user.active ? "active" as const : "inactive" as const;
  return {
    id: user.id,
    name: user.displayName,
    email: user.email,
    initials: initials(user.displayName),
    role: user.role,
    roleLabel: ROLE_LABELS[user.role],
    employmentType: "employee",
    department: user.department,
    title: ROLE_LABELS[user.role],
    manager: "Not reported",
    managerTitle: "Directory authority",
    managerInitials: "ID",
    assignedDevices: 0,
    riskScore: 0,
    riskLevel: "low",
    lastActivity: user.lastLoginAt ? "Directory login observed" : "No endpoint activity linked",
    lastActivityMinutes: user.lastLoginAt ? Math.max(0, Math.floor((Date.now() - new Date(user.lastLoginAt).getTime()) / 60_000)) : Number.MAX_SAFE_INTEGER,
    status,
    location: "Enterprise directory",
    phone: "Not reported",
    joinedAt: user.createdAt,
    lastLogin: user.lastLoginAt ?? "Never observed",
    verified: user.source === "oidc" || user.source === "scim",
    privileged: user.role !== "employee",
    permissions: {
      adminRoles: user.role === "super_admin" || user.role === "it_admin" ? 1 : 0,
      systemPermissions: user.role === "employee" ? 0 : 1,
      securityRoles: user.role === "soc_analyst" ? 1 : 0,
      applicationAccess: 0,
    },
    devices: [],
    accessHistory: [],
    identityContext: {
      authority: "iam",
      iamUserId: user.id,
      endpointUserKeys: [],
      linkState: "unlinked",
      source: user.source,
      matchMethod: undefined,
      authoritativeFields: ["name", "email", "role", "department", "accountState", "directorySource", "lastLogin"],
    },
  };
}

function overlayEndpoint(iam: DirectoryUser, endpoint: DirectoryUser, context: IdentityContext): DirectoryUser {
  return {
    ...endpoint,
    id: iam.id,
    name: iam.name,
    email: iam.email,
    initials: iam.initials,
    role: iam.role,
    roleLabel: iam.roleLabel,
    employmentType: iam.employmentType,
    department: iam.department,
    title: iam.title,
    manager: iam.manager,
    managerTitle: iam.managerTitle,
    managerInitials: iam.managerInitials,
    status: iam.status,
    phone: iam.phone,
    joinedAt: iam.joinedAt,
    lastLogin: iam.lastLogin,
    verified: iam.verified,
    privileged: iam.privileged || endpoint.privileged,
    identityContext: context,
  };
}

export async function getIdentityLinks(scope: EntityScope) {
  if (!(process.env.DATABASE_RUNTIME_URL || process.env.DATABASE_URL)) return [] as EndpointIdentityLink[];
  try {
    return await listIdentityLinks(scope);
  } catch {
    return [] as EndpointIdentityLink[];
  }
}

export async function mergeIamAndEndpointUsers(scope: EntityScope, snapshot: EndpointSnapshot) {
  const endpointUsers = buildEndpointUsers(snapshot);
  const { users: iamUsers } = await listIamUsers(scope, undefined, 1, 10_000);
  let links: EndpointIdentityLink[] = [];
  try {
    links = await reconcileIdentityLinks(scope, endpointUsers, iamUsers);
  } catch {
    links = [];
  }

  const linkByEndpoint = new Map<string, EndpointIdentityLink[]>();
  for (const link of links) {
    const list = linkByEndpoint.get(link.endpointUserKey) ?? [];
    list.push(link);
    linkByEndpoint.set(link.endpointUserKey, list);
  }

  const endpointByIam = new Map<string, DirectoryUser[]>();
  const linkedEndpointKeys = new Set<string>();
  for (const endpoint of endpointUsers) {
    const endpointLinks = linkByEndpoint.get(endpoint.id) ?? [];
    const iamIds = [...new Set(endpointLinks.filter((link) => link.state === "linked" && link.iamUserId).map((link) => link.iamUserId!))];
    if (iamIds.length === 1) {
      linkedEndpointKeys.add(endpoint.id);
      const list = endpointByIam.get(iamIds[0]) ?? [];
      list.push(endpoint);
      endpointByIam.set(iamIds[0], list);
    }
  }

  const merged = iamUsers.map((iamUser) => {
    const base = iamBase(iamUser);
    const observations = endpointByIam.get(iamUser.id) ?? [];
    if (!observations.length) return base;
    const primary = observations.sort((a, b) => b.riskScore - a.riskScore)[0];
    const endpointKeys = observations.map((item) => item.id);
    const allDevices = observations.flatMap((item) => item.devices);
    const devices = [...new Map(allDevices.map((device) => [device.id, device])).values()];
    const riskScore = Math.max(...observations.map((item) => item.riskScore));
    const linkMethods = endpointKeys.flatMap((key) => linkByEndpoint.get(key) ?? []).filter((link) => link.iamUserId === iamUser.id);
    const context: IdentityContext = {
      authority: "iam",
      iamUserId: iamUser.id,
      endpointUserKeys: endpointKeys,
      linkState: linkMethods.some((link) => link.state === "review") ? "review" : "linked",
      matchMethod: linkMethods.some((link) => link.matchMethod === "explicit") ? "explicit" : "exact_username",
      source: iamUser.source,
      authoritativeFields: base.identityContext?.authoritativeFields ?? [],
    };
    const result = overlayEndpoint(base, primary, context);
    result.devices = devices;
    result.assignedDevices = devices.length;
    result.riskScore = riskScore;
    result.riskLevel = observations.sort((a, b) => b.riskScore - a.riskScore)[0].riskLevel;
    return result;
  });

  const unmatched = endpointUsers
    .filter((endpoint) => !linkedEndpointKeys.has(endpoint.id))
    .map((endpoint) => ({
      ...endpoint,
      identityContext: {
        authority: "endpoint_only" as const,
        endpointUserKeys: [endpoint.id],
        linkState: (linkByEndpoint.get(endpoint.id) ?? []).some((link) => link.state === "review") ? "review" as const : "unlinked" as const,
        matchMethod: "unmatched" as const,
        source: "endpoint",
        authoritativeFields: ["endpointUserKey", "devices", "activity", "risk"],
      },
    }));

  return { users: [...merged, ...unmatched].sort((a, b) => b.riskScore - a.riskScore || a.name.localeCompare(b.name)), links };
}
export async function setExplicitIdentityLink(input: {
  scope: EntityScope;
  endpointUserKey: string;
  deviceId: string;
  iamUserId: string;
  actorId: string;
  correlationId: string;
}) {
  const iamUser = await findIamUserById(input.scope, input.iamUserId);
  if (!iamUser) throw new Error("IAM user was not found in the current scope.");
  const link = await persistExplicitIdentityLink({
    scope: input.scope, endpointUserKey: input.endpointUserKey, deviceId: input.deviceId, iamUserId: input.iamUserId, actorId: input.actorId,
  });
  await recordSecurityAuditEvent({
    ...input.scope,
    type: "identity.endpoint_link.explicit",
    actorId: input.actorId,
    actorType: "user",
    targetId: input.iamUserId,
    correlationId: input.correlationId,
    outcome: "success",
    details: { endpointUserKey: input.endpointUserKey, deviceId: input.deviceId, matchMethod: "explicit" },
  });
  return link;
}

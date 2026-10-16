import { z } from "zod";

import { userRoleSchema } from "@/schemas/auth.schema";
import { entityScopeSchema } from "@/schemas/common.schema";

export const directoryUserSchema = entityScopeSchema.extend({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: userRoleSchema,
  roleLabel: z.string().min(1),
  department: z.string().min(1),
  status: z.enum(["active", "invited", "suspended", "inactive"]),
  assignedDevices: z.number().int().nonnegative(),
  riskScore: z.number().min(0).max(100),
}).passthrough();

export const userActionRequestSchema = z.object({
  action: z.enum([
    "assign-role",
    "start-access-review",
    "reset-access",
    "deactivate",
    "reactivate",
    "revoke-sessions",
    "require-mfa",
  ]),
  userIds: z.array(z.string().min(1)).min(1).max(500),
  note: z.string().trim().max(2000).optional(),
  role: z.string().trim().max(100).optional(),
  idempotencyKey: z.string().uuid().optional(),
});

const directoryUserStatusSchema = z.enum(["active", "invited", "suspended", "inactive"]);
const directoryRiskLevelSchema = z.enum(["critical", "high", "medium", "low"]);

const userProviderMetadataSchema = z.object({
  mode: z.enum(["mock", "api", "agent", "unified"]),
  truthState: z.enum(["live", "stale", "demo", "unavailable", "not-configured", "error"]),
  label: z.string().min(1),
  detail: z.string().min(1),
  observedAt: z.string().min(1),
  directorySynchronizedAt: z.string().min(1).nullable(),
  capabilities: z.object({
    list: z.boolean(),
    sync: z.boolean(),
    invite: z.boolean(),
    mutate: z.boolean(),
    prepareActions: z.boolean(),
    export: z.boolean(),
  }),
}).passthrough();

const externalDirectoryUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  initials: z.string().min(1).max(8),
  role: userRoleSchema,
  roleLabel: z.string().min(1),
  employmentType: z.enum(["employee", "contractor", "service-account"]),
  department: z.string().min(1),
  title: z.string().min(1),
  manager: z.string(),
  managerTitle: z.string(),
  managerInitials: z.string().max(8),
  assignedDevices: z.number().int().nonnegative(),
  riskScore: z.number().min(0).max(100),
  riskLevel: directoryRiskLevelSchema,
  lastActivity: z.string().min(1),
  lastActivityMinutes: z.number().nonnegative(),
  status: directoryUserStatusSchema,
  location: z.string(),
  phone: z.string(),
  joinedAt: z.string(),
  lastLogin: z.string(),
  verified: z.boolean(),
  privileged: z.boolean(),
  permissions: z.object({
    adminRoles: z.number().int().nonnegative(),
    systemPermissions: z.number().int().nonnegative(),
    securityRoles: z.number().int().nonnegative(),
    applicationAccess: z.number().int().nonnegative(),
  }),
  devices: z.array(z.object({
    id: z.string().min(1),
    hostname: z.string().min(1),
    os: z.string().min(1),
    status: z.enum(["healthy", "attention", "isolated", "offline"]),
  }).passthrough()),
  accessHistory: z.array(z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    detail: z.string(),
    location: z.string(),
    occurredAt: z.string().min(1),
    tone: z.enum(["success", "info", "warning", "danger"]),
  }).passthrough()),
}).passthrough();

export const userManagementDataSchema = z.object({
  metadata: userProviderMetadataSchema,
  summary: z.object({
    totalUsers: z.number().int().nonnegative(),
    totalUsersDelta: z.number(),
    itTeam: z.number().int().nonnegative(),
    itTeamDelta: z.number(),
    socTeam: z.number().int().nonnegative(),
    socTeamDelta: z.number(),
    privilegedAccounts: z.number().int().nonnegative(),
    privilegedDelta: z.number(),
    staleAccess: z.number().int().nonnegative(),
    staleAccessDelta: z.number(),
    pendingInvites: z.number().int().nonnegative(),
    inviteDelta: z.number(),
    mfaCoverage: z.number().min(0).max(100),
    mfaCoverageDelta: z.number(),
    riskyIdentities: z.number().int().nonnegative(),
    riskyIdentitiesDelta: z.number(),
    directorySyncHealth: z.number().min(0).max(100),
    approvalQueue: z.number().int().nonnegative(),
  }).passthrough(),
  users: z.array(externalDirectoryUserSchema).max(100_000),
  invites: z.array(z.object({
    id: z.string().min(1),
    email: z.string().email(),
    roleLabel: z.string().min(1),
    department: z.string().min(1),
    sentAt: z.string().min(1),
    expiresAt: z.string().min(1),
    status: z.enum(["pending", "accepted", "expired"]),
  }).passthrough()).max(100_000),
  creationOptions: z.object({
    departments: z.array(z.string()),
    managers: z.array(z.string()),
    roles: z.array(z.string()),
    defaults: z.object({
      employee: z.object({ department: z.string(), role: z.string() }),
      team: z.object({ department: z.string(), role: z.string() }),
    }),
  }).passthrough(),
  teamCoverage: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    role: userRoleSchema,
    target: z.number().nonnegative(),
  }).passthrough()),
  roleSummaries: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    members: z.number().int().nonnegative(),
    description: z.string(),
    permissions: z.array(z.string()),
    builtIn: z.boolean(),
  }).passthrough()),
  filterOptions: z.object({
    roles: z.array(z.string()),
    departments: z.array(z.string()),
    statuses: z.array(directoryUserStatusSchema),
  }).passthrough(),
}).passthrough();

import { z } from "zod";

import { entityScopeSchema } from "@/schemas/common.schema";
import { registrationRequestStatuses } from "@/types/auth";

export const userRoleSchema = z.enum([
  "super_admin",
  "it_admin",
  "soc_analyst",
  "it_operator",
  "employee",
]);

export const sessionUserSchema = entityScopeSchema.extend({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: userRoleSchema,
  roleLabel: z.string().min(1),
  initials: z.string().min(1).max(4),
  department: z.string().min(1),
});

const safeInternalPath = z.string().trim().min(1).max(2048).refine(
  (value) => value.startsWith("/") && !value.startsWith("//"),
  "Return path must stay inside this application.",
);

export const loginCredentialsSchema = z.object({
  email: z.string().trim().email().max(240),
  password: z.string().min(8).max(256),
  rememberMe: z.boolean().default(false),
  breakGlassReason: z.string().trim().max(500).optional(),
  returnTo: safeInternalPath.optional(),
}).strict();

export const registrationRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(240),
  organization: z.string().trim().max(160).optional().default(""),
  department: z.string().trim().max(120).optional().default(""),
  accessReason: z.string().trim().min(12).max(1000),
}).strict();

export const registrationRequestActionSchema = z.object({
  action: z.enum(["mark_reviewed", "reject", "mark_fulfilled", "reopen"]),
  notes: z.string().trim().max(1000).optional().default(""),
}).strict();

export const registrationRequestStatusSchema = z.enum(registrationRequestStatuses);

export const registrationRequestRouteParamsSchema = z.object({
  requestId: z.string().trim().min(8).max(120),
}).strict();

export const permissionScopeSchema = z.object({
  departments: z.array(z.string()).optional(),
  environments: z.array(z.string()).optional(),
  locations: z.array(z.string()).optional(),
  deviceGroups: z.array(z.string()).optional(),
  businessServices: z.array(z.string()).optional(),
  deviceTypes: z.array(z.string()).optional(),
});

export const permissionConditionSchema = z.object({
  requiresApprovalForCriticalAssets: z.boolean().optional(),
  expiresAt: z.string().optional(),
  requiresReauthentication: z.boolean().optional(),
});

export const permissionGrantSchema = z.object({
  resource: z.string().min(1),
  action: z.string().min(1),
  scope: permissionScopeSchema.optional(),
  conditions: permissionConditionSchema.optional(),
});

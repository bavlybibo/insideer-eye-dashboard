import { z } from "zod";

import { SERVICE_ACCOUNT_ALLOWED_PERMISSIONS } from "@/types/enterprise-security";

const serviceAccountPermissionSchema = z.enum(SERVICE_ACCOUNT_ALLOWED_PERMISSIONS);

export const createServiceAccountSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(500).optional(),
  permissions: z.array(serviceAccountPermissionSchema).min(1).max(30),
  ttlDays: z.number().int().min(1).max(90).default(30),
});

export const serviceAccountActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rotate"), serviceAccountId: z.string().min(1), ttlDays: z.number().int().min(1).max(90).default(30) }),
  z.object({ action: z.literal("disable"), serviceAccountId: z.string().min(1), reason: z.string().trim().min(12).max(500) }),
  z.object({ action: z.literal("enable"), serviceAccountId: z.string().min(1), reason: z.string().trim().min(12).max(500) }),
]);

export const restoreAuthorizationCreateSchema = z.object({
  backupSha256: z.string().regex(/^[0-9a-f]{64}$/iu),
  targetDatabase: z.literal("insideer_eye"),
  reason: z.string().trim().min(20).max(1000),
  ttlMinutes: z.number().int().min(5).max(60).default(30),
});
export const restoreAuthorizationDecisionSchema = z.object({
  authorizationId: z.string().min(1),
  action: z.enum(["approve","reject"]),
  reason: z.string().trim().min(20).max(1000),
});

export const sessionRevocationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("revoke_session"), sessionId: z.string().min(1), reason: z.string().trim().min(12).max(500) }),
  z.object({ action: z.literal("revoke_user"), userId: z.string().min(1), reason: z.string().trim().min(12).max(500) }),
]);

export const retentionPolicySchema = z.object({
  dataClass: z.enum(["telemetry","agent_health","integration_events","hunting_runs","detection_runs","support_messages","visual_evidence","security_audit"]),
  retentionDays: z.number().int().min(1).max(3650),
  action: z.enum(["retain","delete"]),
  state: z.enum(["enabled","disabled"]).default("enabled"),
  reason: z.string().trim().min(12).max(1000),
});
export const legalHoldCreateSchema = z.object({
  name: z.string().trim().min(3).max(160),
  dataClass: z.enum(["all","telemetry","agent_health","integration_events","hunting_runs","detection_runs","support_messages","visual_evidence","security_audit"]),
  reason: z.string().trim().min(20).max(1000),
  externalReference: z.string().trim().max(300).optional(),
  expiresAt: z.string().datetime().optional(),
});
export const legalHoldReleaseSchema = z.object({
  holdId: z.string().min(1),
  reason: z.string().trim().min(20).max(1000),
});

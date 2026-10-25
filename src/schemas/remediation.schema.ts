import { z } from "zod";

const safeIdentifier = z.string().trim().min(2).max(220);
const hash256 = z.string().regex(/^[a-fA-F0-9]{64}$/);

export const patchCatalogImportSchema = z.object({
  source: z.enum(["windows_quality", "windows_feature", "third_party"]),
  provider: z.string().trim().min(2).max(120),
  providerPatchId: safeIdentifier,
  vendor: z.string().trim().min(1).max(160),
  productId: safeIdentifier,
  productName: z.string().trim().min(1).max(220),
  targetVersion: z.string().trim().min(1).max(120),
  affectedVersions: z.array(z.string().trim().min(1).max(120)).min(1).max(200),
  releaseAt: z.string().datetime(),
  severity: z.enum(["critical", "high", "medium", "low", "unknown"]),
  cveIds: z.array(z.string().regex(/^CVE-\d{4}-\d{4,}$/i)).max(100).default([]),
  knownExploited: z.boolean().default(false),
  rebootRequirement: z.enum(["none", "recommended", "required"]).default("none"),
  rollbackSupported: z.boolean().default(false),
  state: z.enum(["available", "superseded", "withdrawn"]).default("available"),
  trust: z.object({
    sourceVerified: z.boolean(),
    signer: z.string().trim().max(300).optional(),
    sha256: hash256.optional(),
    packageLocator: z.string().trim().url().max(2000).optional(),
    trustDetail: z.string().trim().min(3).max(800),
  }).strict(),
}).strict().superRefine((value, context) => {
  if (value.trust.packageLocator && !value.trust.sha256) {
    context.addIssue({ code: "custom", path: ["trust", "sha256"], message: "A remotely fetched package must be pinned by SHA-256." });
  }
});

const rebootPolicySchema = z.object({
  mode: z.enum(["notify_defer", "deadline", "maintenance_only", "never_force"]),
  graceMinutes: z.number().int().min(0).max(1440),
  deadlineHours: z.number().int().min(1).max(168),
  allowOutsideActiveHours: z.boolean(),
}).strict();

const retryPolicySchema = z.object({
  maxAttempts: z.number().int().min(1).max(5),
  backoffMinutes: z.number().int().min(1).max(1440),
}).strict();

const verificationPolicySchema = z.object({
  strategy: z.enum(["inventory_version", "provider_receipt"]),
  timeoutMinutes: z.number().int().min(5).max(1440),
  minimumWaveSuccessPercent: z.number().int().min(50).max(100),
  maximumWaveFailurePercent: z.number().int().min(0).max(50),
}).strict().refine((value) => value.minimumWaveSuccessPercent + value.maximumWaveFailurePercent >= 100, {
  message: "Success and failure gates leave an ambiguous rollout interval.",
});

export const remediationCampaignCreateSchema = z.object({
  patchId: safeIdentifier,
  name: z.string().trim().min(3).max(160),
  exposureObjectiveId: safeIdentifier.optional(),
  dueAt: z.string().datetime().optional(),
  maintenanceWindow: z.object({ startAt: z.string().datetime(), endAt: z.string().datetime() }).strict().optional(),
  approvalRequired: z.literal(true).default(true),
  rebootPolicy: rebootPolicySchema.default({ mode: "notify_defer", graceMinutes: 30, deadlineHours: 24, allowOutsideActiveHours: false }),
  retryPolicy: retryPolicySchema.default({ maxAttempts: 3, backoffMinutes: 30 }),
  verificationPolicy: verificationPolicySchema.default({ strategy: "inventory_version", timeoutMinutes: 120, minimumWaveSuccessPercent: 95, maximumWaveFailurePercent: 5 }),
}).strict().superRefine((value, context) => {
  if (value.maintenanceWindow) {
    const start = new Date(value.maintenanceWindow.startAt).getTime();
    const end = new Date(value.maintenanceWindow.endAt).getTime();
    if (start >= end || end - start > 7 * 86400_000) context.addIssue({ code: "custom", path: ["maintenanceWindow"], message: "Maintenance window must be ordered and no longer than seven days." });
    if (value.dueAt && end > new Date(value.dueAt).getTime()) context.addIssue({ code: "custom", path: ["maintenanceWindow", "endAt"], message: "Maintenance window must end by the campaign due date." });
  }
});

export const remediationCampaignActionSchema = z.object({
  action: z.enum(["plan", "approve", "start_next_wave", "pause", "resume", "verify", "retry_failed", "rollback", "cancel"]),
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(8).max(800),
}).strict();

export const remediationExceptionCreateSchema = z.object({
  agentId: safeIdentifier,
  exceptionType: z.enum(["defer", "exclude", "risk_acceptance", "incompatible"]),
  reason: z.string().trim().min(8).max(1000),
  expiresAt: z.string().datetime().optional(),
  compensatingControl: z.string().trim().max(1000).optional(),
}).strict().superRefine((value, context) => {
  if (value.exceptionType === "defer" && !value.expiresAt) {
    context.addIssue({ code: "custom", path: ["expiresAt"], message: "A deferral must expire." });
  }
  if (value.exceptionType === "risk_acceptance" && !value.compensatingControl) {
    context.addIssue({ code: "custom", path: ["compensatingControl"], message: "Risk acceptance requires a documented compensating control." });
  }
});

export const endpointPrivilegePolicyCreateSchema = z.object({
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(800).default(""),
  approvalMode: z.enum(["support_approved", "policy_approved"]),
  targetKind: z.enum(["file_hash", "publisher", "package"]),
  targetValue: z.string().trim().min(3).max(500),
  maximumDurationMinutes: z.number().int().min(1).max(60).default(15),
  requireReason: z.boolean().default(true),
  allowChildProcessInheritance: z.boolean().default(false),
}).strict().superRefine((value, context) => {
  if (value.targetValue === "*" || value.targetValue.toLowerCase() === "any") {
    context.addIssue({ code: "custom", path: ["targetValue"], message: "Wildcard elevation is not allowed." });
  }
  if (value.targetKind === "file_hash" && !/^[a-fA-F0-9]{64}$/.test(value.targetValue)) {
    context.addIssue({ code: "custom", path: ["targetValue"], message: "File-hash elevation requires an exact SHA-256." });
  }
});

export const endpointPrivilegeRequestCreateSchema = z.object({
  policyId: safeIdentifier,
  agentId: safeIdentifier,
  reason: z.string().trim().min(8).max(800),
  requestedDurationMinutes: z.number().int().min(1).max(60),
}).strict();

export const endpointPrivilegeRequestActionSchema = z.object({
  action: z.enum(["approve", "deny", "complete"]),
  reason: z.string().trim().min(8).max(800),
}).strict();

export const remediationProviderReceiptSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("patch"),
    workId: safeIdentifier,
    leaseToken: z.string().uuid(),
    attemptId: safeIdentifier,
    state: z.enum(["installed", "reboot_pending", "verified", "failed", "rolled_back"]),
    providerReference: z.string().trim().max(500).optional(),
    errorCode: z.string().trim().max(120).optional(),
    errorDetail: z.string().trim().max(1200).optional(),
    observedAt: z.string().datetime(),
  }).strict(),
  z.object({
    kind: z.literal("privilege"),
    workId: safeIdentifier,
    leaseToken: z.string().uuid(),
    requestId: safeIdentifier,
    state: z.enum(["active", "completed", "failed"]),
    providerReference: z.string().trim().max(500).optional(),
    errorDetail: z.string().trim().max(1200).optional(),
    observedAt: z.string().datetime(),
  }).strict(),
]);

export const remediationProviderCredentialIssueSchema = z.object({
  providerId: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{2,79}$/),
  capabilities: z.array(z.enum(["patch", "privilege"])).min(1).max(2),
  expiresInDays: z.number().int().min(1).max(365).default(90),
  description: z.string().trim().max(500).optional(),
}).strict();

export const remediationProviderCredentialRotateSchema = z.object({
  graceSeconds: z.number().int().min(0).max(900).default(0),
  expiresInDays: z.number().int().min(1).max(365).default(90),
  description: z.string().trim().max(500).optional(),
}).strict();

export const remediationProviderCredentialRevokeSchema = z.object({
  credentialId: z.string().trim().regex(/^[A-Za-z0-9_-]{8,80}$/),
  reason: z.string().trim().min(8).max(500),
}).strict();

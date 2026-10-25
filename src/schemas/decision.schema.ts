import { z } from "zod";

export const decisionRouteParamsSchema = z.object({ decisionId: z.string().min(1) });
export const governedRequestRouteParamsSchema = z.object({ requestId: z.string().min(1) });
export const analystNoteRouteParamsSchema = z.object({
  decisionId: z.string().min(1),
  noteId: z.string().min(1),
});

export const actorReferenceSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  type: z.enum(["user", "service", "system", "team"]),
  role: z.string().optional(),
});

export const entityReferenceSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    "user",
    "device",
    "application",
    "service",
    "network_segment",
    "destination",
    "data_store",
    "control",
    "vulnerability",
    "incident",
    "decision",
    "approval",
    "job",
    "department",
  ]),
  label: z.string().min(1),
  subtitle: z.string().optional(),
  href: z.string().optional(),
  riskScore: z.number().min(0).max(100).optional(),
});

export const approvalSchema = z.object({
  id: z.string().min(1),
  state: z.enum(["not_required", "pending", "approved", "rejected", "expired"]),
  role: z.string().min(1),
  approver: z.string().min(1),
  approverRef: actorReferenceSchema.optional(),
  requiredBy: z.string().min(1),
  decidedAt: z.string().optional(),
  reason: z.string().optional(),
});

export const createGovernedRequestSchema = z.object({
  idempotencyKey: z.string().uuid(),
  decisionId: z.string().min(1),
  decisionVersion: z.number().int().positive(),
  actionId: z.string().min(1),
  actionType: z.string().min(1),
  targetEntities: z.array(entityReferenceSchema).min(1),
  scope: z.string().min(1),
  exclusions: z.array(z.string()),
  businessReason: z.string().trim().min(8),
  owner: actorReferenceSchema,
  approvalChain: z.array(approvalSchema),
  executionProvider: z.string().min(1),
  scheduledWindow: z.string().optional(),
  changeWindow: z.string().optional(),
  dryRun: z.boolean(),
  expectedImpact: z.string().min(1),
  reversibility: z.enum(["fully_reversible", "partially_reversible", "irreversible"]),
  rollbackStrategy: z.string().min(1),
  verificationRule: z.string().min(1),
  evidenceIds: z.array(z.string()),
  relatedIncidentId: z.string().optional(),
  ticketReference: z.string().optional(),
  notes: z.string().optional(),
});

/** @deprecated Kept as an alias for older imports. */

export const updateGovernedRequestSchema = z.object({
  version: z.number().int().positive(),
  scope: z.string().min(1).optional(),
  exclusions: z.array(z.string()).optional(),
  businessReason: z.string().trim().min(8).optional(),
  owner: actorReferenceSchema.optional(),
  scheduledWindow: z.string().optional(),
  dryRun: z.boolean().optional(),
  ticketReference: z.string().optional(),
  notes: z.string().optional(),
  transition: z.object({
    to: z.enum([
      "draft",
      "submitted",
      "evidence_review",
      "approval_required",
      "approved",
      "scheduled",
      "executing",
      "verification_required",
      "verified",
      "completed",
      "rejected",
      "cancelled",
      "failed",
      "rolled_back",
      "expired",
      "blocked",
    ]),
    reason: z.string().optional(),
  }).optional(),
});

export const createAnalystNoteSchema = z.object({
  content: z.string().trim().min(1).max(10_000),
  mentionIds: z.array(z.string().min(1)).optional(),
  visibility: z.enum(["team", "restricted"]).default("team"),
});

export const updateAnalystNoteSchema = z.object({
  version: z.number().int().positive(),
  content: z.string().trim().min(1).max(10_000).optional(),
  visibility: z.enum(["team", "restricted"]).optional(),
});

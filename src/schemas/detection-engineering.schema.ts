import { z } from "zod";

import { huntingQuerySchema } from "@/schemas/agent-exposure.schema";

const scalarSchema = z.union([z.string().max(1000), z.number(), z.boolean()]);
const exceptionValueSchema = z.union([scalarSchema, z.array(scalarSchema).max(100)]);

const detectionRuleExceptionSchema = z.object({
  id: z.string().trim().min(3).max(160),
  field: z.string().trim().min(1).max(100),
  operator: z.enum(["eq", "neq", "contains", "in"]),
  value: exceptionValueSchema,
  reason: z.string().trim().min(3).max(500),
  expiresAt: z.string().datetime().optional(),
}).strict();

const detectionRuleConfigObjectSchema = z.object({
  query: huntingQuerySchema,
  severity: z.enum(["low", "medium", "high", "critical"]),
  mitreTechniques: z.array(z.string().regex(/^T\d{4}(?:\.\d{3})?$/)).max(12).default([]),
  mitreTactics: z.array(z.string().regex(/^TA\d{4}$/)).max(8).default([]),
  entityFields: z.array(z.string().trim().min(1).max(100)).max(8).default([]),
  scheduleMinutes: z.number().int().min(5).max(10080),
  lookbackHours: z.number().int().min(1).max(168),
  thresholdCount: z.number().int().min(1).max(10000).default(1),
  suppressionMinutes: z.number().int().min(0).max(10080).default(60),
  deduplicationFields: z.array(z.string().trim().min(1).max(100)).max(8).default([]),
  exceptions: z.array(detectionRuleExceptionSchema).max(50).default([]),
  evidenceFields: z.array(z.string().trim().min(1).max(100)).min(1).max(16),
  maxAlertsPerRun: z.number().int().min(1).max(150).default(100),
}).strict();

export const detectionRuleConfigSchema = detectionRuleConfigObjectSchema.refine((value) => value.lookbackHours * 60 >= value.scheduleMinutes, {
  message: "Lookback must cover at least one scheduled execution interval.",
  path: ["lookbackHours"],
});

export const detectionRuleCreateSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(800).optional(),
  sourceHuntId: z.string().trim().min(1).max(180).optional(),
  config: detectionRuleConfigSchema,
}).strict();

export const detectionRuleUpdateSchema = z.object({
  expectedVersion: z.number().int().min(1),
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(800).optional(),
  ownerId: z.string().trim().min(1).max(180).optional(),
  changeSummary: z.string().trim().min(3).max(500),
  config: detectionRuleConfigObjectSchema.partial().optional(),
}).strict();

export const detectionRuleActionSchema = z.object({
  action: z.enum(["validate", "test", "backtest", "enable", "disable", "deprecate"]),
  windowHours: z.number().int().min(1).max(168).optional(),
}).strict();

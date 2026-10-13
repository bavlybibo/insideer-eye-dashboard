import { z } from "zod";

import { agentCommandTypes, type AgentJsonObject, type AgentJsonValue } from "@/types/agent-control-plane";
import { huntingQuerySchema } from "@/schemas/agent-exposure.schema";

const agentJsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const agentJsonValueSchema: z.ZodType<AgentJsonValue> = z.lazy(() => z.union([
  agentJsonPrimitiveSchema,
  z.array(agentJsonValueSchema).max(256),
  z.record(z.string().max(120), agentJsonValueSchema),
]));
const agentJsonObjectSchema: z.ZodType<AgentJsonObject> = z.record(z.string().max(120), agentJsonValueSchema);

export const fleetResponseCreateSchema = z.object({
  name: z.string().trim().min(3).max(120),
  commandType: z.enum(agentCommandTypes),
  reason: z.string().trim().min(8).max(600),
  agentIds: z.array(z.string().trim().min(1)).min(1).max(50),
  parameters: agentJsonObjectSchema.optional(),
  dryRun: z.boolean().default(true),
  expiresInMinutes: z.number().int().min(1).max(60).optional(),
}).strict().superRefine((value, context) => {
  if (value.commandType === "terminate_process") {
    context.addIssue({
      code: "custom",
      path: ["commandType"],
      message: "Terminate Process requires one endpoint's Agent-observed exact process identity and is unavailable as a fleet action.",
    });
  }
});

export const savedHuntCreateSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(600).optional(),
  visibility: z.enum(["private", "team"]),
  query: huntingQuerySchema,
}).strict();

export const detectionQueueUpdateSchema = z.object({
  status: z.enum(["new", "acknowledged", "investigating", "resolved", "suppressed"]),
  ownerId: z.string().trim().max(120).optional(),
  note: z.string().trim().max(1200).optional(),
  suppressedUntil: z.string().datetime().optional(),
  incidentId: z.string().trim().max(160).optional(),
}).strict();

export const exposureSyncSchema = z.object({
  agentId: z.string().trim().min(1).optional(),
  forceRefresh: z.boolean().default(false),
}).strict();


export const huntingScheduleCreateSchema = z.object({
  savedQueryId: z.string().trim().min(1).max(180),
  cadenceMinutes: z.number().int().min(60).max(10080),
  enabled: z.boolean().optional(),
}).strict();

export const updateRingAssignSchema = z.object({
  agentIds: z.array(z.string().trim().min(1)).min(1).max(100),
  desiredRing: z.enum(["canary", "pilot", "broad", "stable", "manual", "hold"]),
  targetVersion: z.string().trim().min(1).max(80).optional(),
}).strict();


export const huntingScheduleUpdateSchema = z.object({
  state: z.enum(["enabled", "paused"]).optional(),
  cadenceMinutes: z.number().int().min(60).max(10080).optional(),
}).strict().refine(
  (value) => value.state !== undefined || value.cadenceMinutes !== undefined,
  { message: "At least one scheduled-hunt field must be provided." },
);


export const entityGraphQuerySchema = z.object({
  windowHours: z.coerce.number().int().min(1).max(168).default(24),
  maxNodes: z.coerce.number().int().min(25).max(400).default(220),
  focusType: z.enum(["user","device","process","file","ip","domain","software","vulnerability","application"]).optional(),
  focusId: z.string().trim().min(1).max(320).optional(),
}).strict().refine((value) => Boolean(value.focusType) === Boolean(value.focusId), {
  message: "focusType and focusId must be supplied together.",
});

export const entityCriticalityUpsertSchema = z.object({
  entityType: z.enum(["user","device","process","file","ip","domain","software","vulnerability","application"]),
  entityId: z.string().trim().min(3).max(320),
  displayName: z.string().trim().max(300).optional(),
  criticality: z.enum(["tier0","tier1","tier2","tier3","unclassified"]),
  rationale: z.string().trim().max(800).default(""),
}).strict();

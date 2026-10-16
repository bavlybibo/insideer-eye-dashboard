import { z } from "zod";

import { technicianCapabilities } from "@/types/agent-control-plane";
import { remoteSupportInputKinds, remoteSupportItActions, remoteSupportProviderCapabilities } from "@/types/support";

const boundedString = z.string().trim().min(1).max(500);
const jsonPrimitive = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);
const jsonValue: z.ZodType<unknown> = z.lazy(() => z.union([
  jsonPrimitive,
  z.array(jsonValue).max(128),
  z.record(z.string().max(100), jsonValue),
]));
const boundedRecord = z.record(z.string().max(100), jsonValue);

export const fleetPerformanceReportSchema = z.object({
  schemaVersion: z.literal("fleet-performance-v1"),
  deviceId: z.string().min(3).max(200),
  agentVersion: z.string().min(1).max(80),
  adaptiveMode: z.enum(["normal", "incident", "conserve", "recovery"]),
  cpuPercent: z.number().min(0).max(100),
  memoryBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  queueDepth: z.number().int().nonnegative().max(10_000_000),
  queueUtilizationPercent: z.number().int().min(0).max(100),
  lowPriorityCycleDivisor: z.number().int().min(1).max(16),
  shedLowPriorityCycles: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  highPriorityLatencyTargetMs: z.number().int().min(100).max(10_000),
  sensorActive: z.number().int().nonnegative().max(10_000),
  sensorDegraded: z.number().int().nonnegative().max(10_000),
  observedAt: z.string().datetime(),
}).strict();

const deviceHealthSchema = z.object({
  score: z.number().int().min(0).max(100),
  state: boundedString,
  cpuPercent: z.number().min(0).max(100),
  memoryPercent: z.number().min(0).max(100),
  diskFreePercent: z.number().min(0).max(100).optional(),
  uptimeSeconds: z.number().int().nonnegative().max(315_576_000),
  rebootPending: z.boolean(),
  networkState: boundedString,
  reasons: z.array(z.string().max(500)).max(32),
  observedAt: z.string().datetime().optional(),
}).strict();

export const endpointOperationsReportSchema = z.object({
  schemaVersion: z.literal("endpoint-operations-v1"),
  enabled: z.boolean(),
  policySource: z.string().max(200),
  mode: z.enum(["observe", "manage"]),
  deviceHealth: deviceHealthSchema,
  appHealth: z.object({
    state: z.string().max(80),
    monitoredApps: z.number().int().nonnegative().max(1_000_000),
    degradedApps: z.number().int().nonnegative().max(1_000_000),
    resourcePressureApps: z.number().int().nonnegative().max(1_000_000),
    reliabilityDataState: z.string().max(120),
    crashEvents24h: z.number().int().nonnegative().max(1_000_000).optional(),
    topApps: z.array(boundedRecord).max(50),
    observedAt: z.string().datetime().optional(),
  }).strict(),
  patchManagement: boundedRecord,
  softwareManagement: boundedRecord,
  selfHealing: boundedRecord,
  lastRefreshedAt: z.string().datetime().optional(),
}).strict();

export const endpointOperationsActionResultSchema = z.object({
  state: z.enum(["verified", "completed", "provider_required", "suppressed", "escalated", "failed"]),
  summary: z.string().trim().min(1).max(2000),
  providerAttested: z.boolean(),
  observedAt: z.string().datetime(),
}).strict();

export const endpointOperationsActionRouteParamsSchema = z.object({
  actionId: z.string().min(6).max(200),
}).strict();

export const technicianCapabilitySchema = z.enum(technicianCapabilities);
export const technicianAccessChallengeSchema = z.object({
  schemaVersion: z.literal("1.0"),
  deviceId: z.string().min(3).max(200),
  requestedAt: z.string().datetime(),
  reason: z.string().trim().min(10).max(1000),
  requestedCapabilities: z.array(technicianCapabilitySchema).min(1).max(13),
}).strict();

export const technicianSessionRouteParamsSchema = z.object({
  sessionId: z.string().min(6).max(200),
}).strict();
export const technicianEndSchema = z.object({ observedAt: z.string().datetime() }).strict();

export const operatorTechnicianApprovalSchema = z.object({
  challengeId: z.string().min(6).max(200),
  challengeCode: z.string().regex(/^\d{6}$/),
  capabilities: z.array(technicianCapabilitySchema).min(1).max(13),
  durationMinutes: z.number().int().min(5).max(60).default(15),
  reason: z.string().trim().min(10).max(1000),
}).strict();

export const remoteProviderWaitQuerySchema = z.object({
  timeoutSeconds: z.coerce.number().int().min(5).max(55).default(25),
  cursor: z.string().max(200).default("0"),
});

export const remoteProviderStateSchema = z.object({
  schemaVersion: z.literal("1.0"),
  sessionId: z.string().min(6).max(200),
  providerState: z.string().min(1).max(120),
  providerCapabilities: z.array(z.enum(remoteSupportProviderCapabilities)).max(remoteSupportProviderCapabilities.length).default([]),
  mediaState: boundedRecord,
  observedAt: z.string().datetime(),
}).strict();

export const remoteItActionResultSchema = z.object({
  actionId: z.string().min(6).max(200),
  sessionId: z.string().min(6).max(200),
  action: z.enum(remoteSupportItActions),
  success: z.boolean(),
  summary: z.string().min(1).max(2000),
  observedAt: z.string().datetime(),
  accessLevel: z.enum(["view_only", "control", "elevated"]),
}).strict();
export const remoteActionRouteParamsSchema = z.object({
  sessionId: z.string().min(6).max(200),
  actionId: z.string().min(6).max(200),
}).strict();

const remoteSupportInputSchema = z.object({
  kind: z.enum(remoteSupportInputKinds),
  x: z.number().int().min(0).max(100_000).optional(),
  y: z.number().int().min(0).max(100_000).optional(),
  button: z.enum(["left", "right", "middle"]).optional(),
  wheelDelta: z.number().int().min(-2400).max(2400).optional(),
  virtualKey: z.number().int().min(1).max(255).optional(),
}).strict().superRefine((value, context) => {
  if (["pointer_move", "pointer_button_down", "pointer_button_up"].includes(value.kind) && (value.x === undefined || value.y === undefined)) context.addIssue({ code: "custom", message: "Pointer input requires x and y coordinates." });
  if (["pointer_button_down", "pointer_button_up"].includes(value.kind) && value.button === undefined) context.addIssue({ code: "custom", message: "Pointer button input requires a button." });
  if (value.kind === "wheel" && value.wheelDelta === undefined) context.addIssue({ code: "custom", message: "Wheel input requires wheelDelta." });
  if (["key_down", "key_up"].includes(value.kind) && value.virtualKey === undefined) context.addIssue({ code: "custom", message: "Keyboard input requires virtualKey." });
});

export const remoteSupportProviderEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("input"), input: remoteSupportInputSchema }).strict(),
  z.object({ kind: z.literal("it_action"), action: z.enum(remoteSupportItActions), reason: z.string().trim().min(5).max(1000) }).strict(),
]);

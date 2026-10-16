import { z } from "zod";

import { entityScopeSchema, routeEntityIdSchema } from "@/schemas/common.schema";

export const riskLevelSchema = z.enum(["critical", "high", "medium", "low"]);

export const deviceSchema = entityScopeSchema.extend({
  id: z.string().min(1),
  hostname: z.string().min(1),
  displayName: z.string().min(1),
  department: z.string().min(1),
  os: z.enum(["Windows", "Linux", "macOS"]),
  status: z.enum(["online", "offline", "isolated", "degraded"]),
  riskScore: z.number().min(0).max(100),
  riskLevel: riskLevelSchema,
  healthScore: z.number().min(0).max(100),
  lastSeen: z.string().min(1),
}).passthrough();

export const deviceActionTypeSchema = z.enum([
  "scan",
  "isolate",
  "release",
  "collect-logs",
  "flush-queue",
  "restart-agent",
  "request-update",
  "assign-policy",
  "remote-session",
]);

export const deviceActionRequestSchema = z.object({
  action: deviceActionTypeSchema,
  targets: z.array(z.string().min(1)).min(1).max(500),
  reason: z.string().trim().min(3).max(2000),
  ticketId: z.string().trim().max(100).optional(),
  approvalPolicyId: z.string().trim().max(100).optional(),
  idempotencyKey: z.string().uuid(),
  expectedImpact: z.object({
    affectedTargets: z.number().int().positive(),
    serviceInterruption: z.enum(["none", "low", "medium", "high"]),
    reversible: z.boolean(),
  }).optional(),
  requestedAt: z.string().min(1),
  expiresAt: z.string().min(1).optional(),
});

export const deviceRouteParamsSchema = z.object({ deviceId: routeEntityIdSchema });

const deviceInventoryItemSchema = z.object({
  id: z.string().min(1),
  hostname: z.string().min(1),
  displayName: z.string().min(1),
  user: z.string(),
  userEmail: z.string().email(),
  department: z.string().min(1),
  os: z.enum(["Windows", "Linux", "macOS"]),
  osVersion: z.string(),
  type: z.enum(["laptop", "desktop", "server", "virtual"]),
  status: z.enum(["online", "offline", "isolated", "degraded"]),
  agentStatus: z.enum(["connected", "stale", "disconnected"]),
  riskScore: z.number().min(0).max(100),
  riskLevel: riskLevelSchema,
  healthScore: z.number().min(0).max(100),
  lastSeen: z.string().min(1),
  lastSeenMinutes: z.number().nonnegative(),
  ipAddress: z.string().min(1),
  policy: z.string(),
  patchStatus: z.enum(["current", "important", "critical", "unknown"]),
  encryption: z.enum(["encrypted", "partial", "not-encrypted", "unknown"]),
  vulnerabilities: z.number().int().nonnegative(),
  criticalVulnerabilities: z.number().int().nonnegative(),
  incidents: z.number().int().nonnegative(),
  tags: z.array(z.string()),
}).passthrough();

export const deviceInventoryDataSchema = z.object({
  summary: z.object({
    total: z.number().int().nonnegative(),
    online: z.number().int().nonnegative(),
    attention: z.number().int().nonnegative(),
    isolated: z.number().int().nonnegative(),
    offline: z.number().int().nonnegative(),
    highRisk: z.number().int().nonnegative(),
    highRiskThreshold: z.number().min(0).max(100),
    patchCompliance: z.number().min(0).max(100),
    agentCoverage: z.number().min(0).max(100),
    encryptionCoverage: z.number().min(0).max(100),
    staleAgents: z.number().int().nonnegative(),
    policyConflicts: z.number().int().nonnegative(),
  }).passthrough(),
  devices: z.array(deviceInventoryItemSchema).max(100_000),
  filterOptions: z.object({
    departments: z.array(z.string()),
    policies: z.array(z.string()),
  }).passthrough(),
  availability: z.object({
    state: z.enum(["observed-zero", "no-results", "unknown", "no-data-window", "not-collected", "provider-unavailable", "permission-denied", "not-configured", "loading", "error"]),
    detail: z.string(),
    source: z.enum(["native-agent", "external-provider", "none"]),
  }).optional(),
}).passthrough();

const deviceHardwareSchema = z.object({
  manufacturer: z.string(),
  model: z.string(),
  serialNumber: z.string(),
  processor: z.string(),
  memory: z.string(),
  storage: z.string(),
  biosVersion: z.string(),
}).passthrough();

const deviceFindingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  severity: riskLevelSchema,
  category: z.enum(["vulnerability", "incident", "threat", "configuration"]),
  status: z.enum(["open", "contained", "resolved", "accepted"]),
  detectedAt: z.string().min(1),
  description: z.string().min(1),
  recommendation: z.string().min(1),
}).passthrough();

const deviceSoftwareSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string(),
  publisher: z.string(),
  installedAt: z.string(),
  risk: z.enum(["critical", "high", "medium", "low", "none"]),
  status: z.enum(["approved", "unapproved", "outdated"]),
}).passthrough();

const deviceConnectionSchema = z.object({
  id: z.string().min(1),
  destination: z.string().min(1),
  domain: z.string(),
  protocol: z.string(),
  port: z.number().int().nonnegative(),
  direction: z.enum(["inbound", "outbound"]),
  volume: z.string(),
  lastSeen: z.string(),
  risk: z.enum(["critical", "high", "medium", "low", "none"]),
}).passthrough();

const devicePolicySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string(),
  mode: z.enum(["monitor", "warn", "approval", "block", "remediate"]),
  status: z.enum(["enforced", "pending", "conflict", "exception"]),
  appliedAt: z.string(),
}).passthrough();

const deviceTimelineEventSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  timestamp: z.string(),
  category: z.enum(["security", "system", "policy", "user", "action"]),
  tone: z.enum(["success", "warning", "danger", "info", "neutral"]),
  actor: z.string().optional(),
}).passthrough();

const deviceRiskDimensionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  score: z.number().min(0).max(100).optional(),
  valueLabel: z.string(),
  detail: z.string(),
  measurementState: z.enum(["measured", "derived", "contextual", "unavailable"]),
  source: z.string(),
  calculation: z.string().optional(),
}).passthrough();

const deviceRiskAssessmentSchema = z.object({
  truthState: z.enum(["provider_observed", "simulated", "delayed", "partial"]),
  calculatedAt: z.string(),
  calculationVersion: z.string(),
  dataCompleteness: z.number().min(0).max(100),
  limitations: z.array(z.string()),
  dimensions: z.array(deviceRiskDimensionSchema),
}).passthrough();

export const deviceDetailSchema = deviceInventoryItemSchema.extend({
  enrolledAt: z.string(),
  agentVersion: z.string(),
  publicIp: z.string(),
  macAddress: z.string(),
  location: z.string(),
  manager: z.string(),
  hardware: deviceHardwareSchema,
  findings: z.array(deviceFindingSchema),
  software: z.array(deviceSoftwareSchema),
  connections: z.array(deviceConnectionSchema),
  policies: z.array(devicePolicySchema),
  timeline: z.array(deviceTimelineEventSchema),
  riskAssessment: deviceRiskAssessmentSchema.optional(),
}).passthrough();

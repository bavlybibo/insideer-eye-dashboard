import { z } from "zod";

import { entityScopeSchema, routeEntityIdSchema } from "@/schemas/common.schema";
import { providerRuntimeMetadataSchema } from "@/schemas/provider.schema";
import {
  agentCapabilityIds,
  agentCommandStates,
  agentCommandTypes,
  agentSensorStates,
  type AgentJsonObject,
  type AgentJsonValue,
} from "@/types/agent-control-plane";

const agentCapabilityIdSchema = z.enum(agentCapabilityIds);
const agentSensorStateSchema = z.enum(agentSensorStates);
const agentCommandTypeSchema = z.enum(agentCommandTypes);
const agentCommandStateSchema = z.enum(agentCommandStates);
const agentJsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const agentJsonValueSchema: z.ZodType<AgentJsonValue> = z.lazy(() =>
  z.union([agentJsonPrimitiveSchema, z.array(agentJsonValueSchema), z.record(z.string(), agentJsonValueSchema)]),
);
const agentJsonObjectSchema: z.ZodType<AgentJsonObject> = z.record(z.string(), agentJsonValueSchema);

export const agentOperatingSystemSchema = z.enum(["windows", "linux", "macos"]);
export const agentArchitectureSchema = z.enum(["x64", "arm64"]);
export const agentChannelSchema = z.enum(["stable", "preview", "extended"]);
export const agentFleetStatusSchema = z.enum([
  "healthy",
  "attention",
  "offline",
  "outdated",
  "enrolling",
  "unenrolled",
]);
export const agentEnrollmentStateSchema = z.enum([
  "draft",
  "contract_generated",
  "awaiting_deployment",
  "waiting_for_heartbeat",
  "connected",
  "expired",
  "cancelled",
  "failed",
]);
export const agentServiceStateSchema = z.enum([
  "connected",
  "connecting",
  "degraded",
  "unavailable",
  "not_configured",
  "authentication_failed",
]);

export const agentFleetSummarySchema = entityScopeSchema.merge(providerRuntimeMetadataSchema).extend({
  installed: z.number().int().nonnegative(),
  healthy: z.number().int().nonnegative(),
  attention: z.number().int().nonnegative(),
  offline: z.number().int().nonnegative(),
  outdated: z.number().int().nonnegative(),
  enrolling: z.number().int().nonnegative(),
  coveragePercent: z.number().min(0).max(100),
  latestStableVersion: z.string().min(1),
  latestStableVersions: z.object({ windows: z.string().min(1), linux: z.string().min(1) }).optional(),
  heartbeatFreshnessSeconds: z.number().int().nonnegative(),
  policyAcknowledgementPercent: z.number().min(0).max(100),
  telemetryCoveragePercent: z.number().min(0).max(100),
  serviceState: agentServiceStateSchema,
  calculatedAt: z.string().min(1),
});

export const managedAgentSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  deviceId: routeEntityIdSchema,
  hostname: z.string().min(1),
  os: agentOperatingSystemSchema,
  architecture: agentArchitectureSchema,
  channel: agentChannelSchema,
  version: z.string().min(1),
  latestVersion: z.string().min(1),
  status: agentFleetStatusSchema,
  healthScore: z.number().min(0).max(100),
  lastHeartbeatAt: z.string().optional(),
  heartbeatAgeSeconds: z.number().int().nonnegative().optional(),
  policyId: z.string().optional(),
  policyName: z.string().optional(),
  policyVersion: z.string().optional(),
  policyState: z.enum(["acknowledged", "pending", "failed", "unassigned"]),
  telemetryState: z.enum(["streaming", "delayed", "disabled", "not_available"]),
  telemetryLastEventAt: z.string().optional(),
  agentResources: z.object({ cpuPercent: z.number().min(0).max(100), memoryBytes: z.number().int().nonnegative() }).optional(),
  queuedTelemetryEvents: z.number().int().nonnegative(),
  department: z.string().min(1),
  site: z.string().min(1),
  owner: z.string().min(1),
  installationSource: z.enum(["manual", "mdm", "image", "api"]),
  lastError: z.string().optional(),
  firstConnectedAt: z.string().optional(),
  integrityState: z.enum(["verified", "warning", "failed", "unknown"]).optional(),
  sensorStates: z
    .array(
      z.object({
        id: agentCapabilityIdSchema,
        state: agentSensorStateSchema,
        lastObservedAt: z.string().optional(),
        lastError: z.string().optional(),
        supported: z.boolean(),
      }),
    )
    .optional(),
  queueIntegrityHash: z.string().optional(),
  lastIntegrityVerifiedAt: z.string().optional(),
  capabilities: z.array(z.string()).optional(),
});

export const agentCommandSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  agentId: routeEntityIdSchema,
  commandType: agentCommandTypeSchema,
  state: agentCommandStateSchema,
  reason: z.string().min(1),
  parameters: z.record(z.string(), agentJsonPrimitiveSchema),
  requestedBy: z.string().min(1),
  approvedBy: z.string().optional(),
  idempotencyKey: z.string().min(1),
  createdAt: z.string().min(1),
  approvedAt: z.string().optional(),
  queuedAt: z.string().optional(),
  deliveredAt: z.string().optional(),
  acknowledgedAt: z.string().optional(),
  startedAt: z.string().optional(),
  verificationStartedAt: z.string().optional(),
  completedAt: z.string().optional(),
  failedAt: z.string().optional(),
  cancelledAt: z.string().optional(),
  expiresAt: z.string().min(1),
  agentResult: agentJsonObjectSchema.optional(),
  failureReason: z.string().optional(),
  verificationSummary: z.string().optional(),
  verificationHash: z.string().optional(),
  auditReference: z.string().min(1),
  version: z.number().int().positive(),
  updatedAt: z.string().min(1),
});

export const agentEnrollmentOptionSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  label: z.string().min(1),
});

export const agentEnrollmentRequestSchemaV2 = z.object({
  os: agentOperatingSystemSchema,
  architecture: agentArchitectureSchema,
  channel: agentChannelSchema,
  hostname: z.string().trim().min(1).max(100).optional(),
  policyId: routeEntityIdSchema,
  departmentId: routeEntityIdSchema,
  siteId: routeEntityIdSchema,
  environmentId: routeEntityIdSchema,
  enrollmentMethod: z.enum(["manual", "mdm", "golden_image", "api"]),
  expiresInMinutes: z.number().int().min(5).max(1440),
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().uuid(),
});

export const agentEnrollmentContractSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  state: agentEnrollmentStateSchema,
  enrollmentToken: z.string().min(24).optional(),
  tokenPrefix: z.string().min(1),
  rawTokenAvailable: z.boolean(),
  expiresAt: z.string().min(1),
  apiBaseUrl: z.string().url(),
  command: z.string().min(1),
  os: agentOperatingSystemSchema,
  architecture: agentArchitectureSchema,
  channel: agentChannelSchema,
  checksum: z.string().min(1),
  certificateMode: z.literal("bearer_credential"),
  policyId: routeEntityIdSchema,
  departmentId: routeEntityIdSchema,
  siteId: routeEntityIdSchema,
  createdAt: z.string().min(1),
  auditReference: z.string().min(1),
  contractVersion: z.literal("agent-control-v1"),
});

export const agentEnrollmentRecordSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  hostname: z.string().min(1),
  os: agentOperatingSystemSchema,
  architecture: agentArchitectureSchema,
  state: agentEnrollmentStateSchema,
  requestedBy: z.string().min(1),
  requestedAt: z.string().min(1),
  expiresAt: z.string().min(1),
  lastTransitionAt: z.string().min(1),
  department: z.string().min(1),
  site: z.string().min(1),
  policy: z.string().min(1),
  deploymentMethod: z.string().min(1),
  auditReference: z.string().min(1),
  failureReason: z.string().optional(),
  tokenPrefix: z.string().optional(),
  rawTokenAvailable: z.boolean().optional(),
});

export const agentReleaseSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  version: z.string().min(1),
  channel: agentChannelSchema,
  os: agentOperatingSystemSchema,
  architecture: agentArchitectureSchema,
  releasedAt: z.string().min(1),
  supportEndsAt: z.string().min(1),
  adoptionPercent: z.number().min(0).max(100),
  mandatory: z.boolean(),
  signatureStatus: z.enum(["verified", "pending", "failed"]),
  artifactState: z.enum(["available", "awaiting_repository", "retired"]),
});

export const agentBackendReadinessItemSchema = entityScopeSchema.extend({
  id: routeEntityIdSchema,
  area: z.string().min(1),
  status: z.enum(["ready", "partial", "blocked", "external_dependency"]),
  owner: z.enum(["frontend", "backend_core", "agent_team", "platform"]),
  contract: z.string().min(1),
  authentication: z.string().min(1),
  endpoint: z.string().optional(),
  currentState: z.string().min(1),
  requiredBeforeProduction: z.array(z.string()),
});

export const agentBackendReadinessSchema = entityScopeSchema.merge(providerRuntimeMetadataSchema).extend({
  overall: z.enum(["ready", "partial", "blocked", "external_dependency"]),
  contractVersion: z.string().min(1),
  apiGatewayReady: z.boolean(),
  runtimeValidationReady: z.boolean(),
  auditPreparationReady: z.boolean(),
  externalAgentServiceConnected: z.boolean(),
  items: z.array(agentBackendReadinessItemSchema),
  blockers: z.array(z.string()),
  nextIntegrationSteps: z.array(z.string()),
  generatedAt: z.string().min(1),
});

export const agentEnrollmentConfigurationSchema = entityScopeSchema.extend({
  monitoringOnly: z.boolean().optional(),
  supportedOs: z.array(agentOperatingSystemSchema),
  supportedArchitectures: z.array(agentArchitectureSchema),
  supportedChannels: z.array(agentChannelSchema),
  policies: z.array(agentEnrollmentOptionSchema),
  departments: z.array(agentEnrollmentOptionSchema),
  sites: z.array(agentEnrollmentOptionSchema),
  defaultPolicyId: routeEntityIdSchema,
  defaultDepartmentId: routeEntityIdSchema,
  defaultSiteId: routeEntityIdSchema,
  heartbeatTimeoutSeconds: z.number().int().positive(),
  contractExpiryOptions: z.array(z.number().int().positive()),
  secureStorageNotice: z.string().min(1),
});

export const agentManagementWorkspaceDataSchema = entityScopeSchema.merge(providerRuntimeMetadataSchema).extend({
  summary: agentFleetSummarySchema,
  agents: z.array(managedAgentSchema),
  enrollments: z.array(agentEnrollmentRecordSchema),
  releases: z.array(agentReleaseSchema),
  commands: z.array(agentCommandSchema),
  activeProviderMode: z.enum(["api", "postgres"]),
  environmentLabel: z.string(),
  readiness: agentBackendReadinessSchema,
  enrollment: agentEnrollmentConfigurationSchema,
  service: z.object({
    state: agentServiceStateSchema,
    label: z.string().min(1),
    contractVersion: z.string().min(1),
    capabilities: z.array(z.string()),
    lastObservedAt: z.string().min(1),
  }),
});

export const agentEnrollmentActionRequestSchema = z.object({
  action: z.enum(["cancel", "check_status", "regenerate_contract"]),
  enrollmentId: routeEntityIdSchema,
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().uuid(),
});

export const agentEnrollmentParamsSchema = z.object({
  enrollmentId: routeEntityIdSchema,
});

import { z } from "zod";

import {
  findPrivacyProhibitedTelemetryField,
  telemetryEventBaseSchema,
} from "@/schemas/insider-risk.schema";
import { endpointSessionPresenceSchema } from "@/schemas/agent-session-presence.schema";
import {
  agentCapabilityIds,
  agentCommandStates,
  agentCommandTypes,
  agentIntegrityStates,
  agentSensorStates,
  type AgentJsonValue,
} from "@/types/agent-control-plane";

export { agentCommandCreateSchema } from "@/schemas/agent-command-create.schema";

export const agentCapabilityIdSchema = z.enum(agentCapabilityIds);
export const agentSensorStateSchema = z.enum(agentSensorStates);
export const agentIntegrityStateSchema = z.enum(agentIntegrityStates);
export const agentCommandTypeSchema = z.enum(agentCommandTypes);
export const agentCommandStateSchema = z.enum(agentCommandStates);

const agentJsonValueSchema: z.ZodType<AgentJsonValue> = z.lazy(() => z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(agentJsonValueSchema).max(256),
  z.record(z.string().max(120), agentJsonValueSchema),
]));

export const agentEnrollmentExchangeSchema = z.object({
  schemaVersion: z.literal("1.0"),
  enrollmentId: z.string().min(8).max(200),
  enrollmentToken: z.string().min(24).max(500),
  device: z.object({
    deviceId: z.string().min(8).max(200),
    hostname: z.string().min(1).max(100),
    os: z.enum(["windows", "linux", "macos"]),
    architecture: z.enum(["x64", "arm64"]),
  }).strict(),
  agent: z.object({
    version: z.string().min(1).max(60),
    channel: z.enum(["stable", "preview", "extended"]),
    capabilities: z.array(agentCapabilityIdSchema).min(1).max(64),
  }).strict(),
  observedAt: z.string().datetime(),
}).strict();

export const agentHeartbeatSensorSchema = z.object({
  id: agentCapabilityIdSchema,
  state: agentSensorStateSchema,
  lastObservedAt: z.string().datetime().optional(),
  lastError: z.string().max(1000).optional(),
  fidelity: z.string().min(1).max(80).optional(),
  quality: z.object({
    schemaVersion: z.enum(["1.0", "1.1", "1.2", "1.3"]),
    provider: z.string().min(1).max(160),
    collectionMode: z.enum(["starting", "native_event", "native_wake_reconciled", "reconciliation", "filesystem_notify", "session_bridge", "polling_metadata", "internal_runtime", "composite", "simulated", "unavailable"]),
    coverage: z.enum(["full", "partial", "unavailable", "unknown"]),
    coverageScopeId: z.string().max(240).default(""),
    providers: z.array(z.object({
      providerId: z.string().min(1).max(160),
      provider: z.string().min(1).max(160),
      required: z.boolean().default(false),
      state: agentSensorStateSchema,
      collectionMode: z.enum(["starting", "native_event", "native_wake_reconciled", "reconciliation", "filesystem_notify", "session_bridge", "polling_metadata", "internal_runtime", "composite", "simulated", "unavailable"]),
      coverage: z.enum(["full", "partial", "unavailable", "unknown"]),
      coverageScopeId: z.string().max(240).default(""),
      lastProviderAt: z.string().datetime().optional(),
      lastEventAt: z.string().datetime().optional(),
      lastStateTransitionAt: z.string().datetime().optional(),
      providerGeneration: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      loss: z.object({
        edgeChannelDropped: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
        nativeEventsLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
        nativeRealtimeBuffersLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
        nativeLogBuffersLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
        nativeLossTelemetry: z.enum(["available", "unavailable", "not_applicable", "unknown"]).default("unknown"),
        lastLossAt: z.string().datetime().optional(),
      }).default({
        edgeChannelDropped: 0,
        nativeEventsLost: 0,
        nativeRealtimeBuffersLost: 0,
        nativeLogBuffersLost: 0,
        nativeLossTelemetry: "unknown",
      }),
      droppedEvents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      restartCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      detail: z.string().max(2000).optional(),
    }).strict()).max(32).default([]),
    lastProviderAt: z.string().datetime().optional(),
    lastEventAt: z.string().datetime().optional(),
    lastStateTransitionAt: z.string().datetime().optional(),
    providerGeneration: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    loss: z.object({
      edgeChannelDropped: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      nativeEventsLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      nativeRealtimeBuffersLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      nativeLogBuffersLost: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      nativeLossTelemetry: z.enum(["available", "unavailable", "not_applicable", "unknown"]).default("unknown"),
      lastLossAt: z.string().datetime().optional(),
    }).default({
      edgeChannelDropped: 0,
      nativeEventsLost: 0,
      nativeRealtimeBuffersLost: 0,
      nativeLogBuffersLost: 0,
      nativeLossTelemetry: "unknown",
    }),
    droppedEvents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    restartCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    detail: z.string().max(2000).optional(),
  }).strict().optional(),
}).strict();

const agentEnterpriseHeartbeatSchema = z.object({
  healthScore: z.number().int().min(0).max(100),
  healthState: z.string().min(1).max(80),
  performanceState: z.string().min(1).max(80),
  tamperState: z.string().min(1).max(80),
  updateRing: z.string().min(1).max(80),
  updateState: z.string().min(1).max(80),
  transportState: z.string().min(1).max(80),
  deploymentState: z.string().min(1).max(120),
  hardeningState: z.string().min(1).max(120).optional(),
}).strict();

const heartbeatTruthReceiptSchema = z.object({
  protocol: z.string().min(1).max(120),
  receiptId: z.string().min(1).max(200).optional(),
  correlationId: z.string().min(1).max(200).optional(),
  authorityVersion: z.string().min(1).max(40).optional(),
  authorityBundleSha256: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
  receivedAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
}).strict();

const heartbeatOperationalTruthSchema = z.object({
  state: z.enum(["live", "cached", "delayed", "degraded", "unavailable", "demo", "simulated", "inferred"]),
  source: z.string().min(1).max(240),
  authority: z.enum(["endpoint_runtime", "control_plane", "policy_engine", "endpoint_queue", "provider", "derived", "demo"]),
  provenance: z.enum(["direct_observation", "local_integrity_verification", "authority_receipt", "policy_authority_receipt", "transport_authenticated", "provider_attestation", "derived", "demo_fixture", "simulated", "unknown"]),
  freshness: z.enum(["current", "aging", "stale", "unknown"]),
  observedAt: z.string().datetime().optional(),
  verifiedAt: z.string().datetime().optional(),
  freshUntil: z.string().datetime().optional(),
  confidence: z.number().int().min(0).max(100).optional(),
  completeness: z.number().int().min(0).max(100).optional(),
  detail: z.string().max(2000).optional(),
  correlationId: z.string().max(200).optional(),
  receipt: heartbeatTruthReceiptSchema.optional(),
}).strict();

const heartbeatHealthScoreSchema = z.object({
  scoreId: z.string().min(1).max(120),
  label: z.string().min(1).max(160),
  value: z.number().int().min(0).max(100).optional(),
  state: z.string().min(1).max(80),
  authority: z.enum(["endpoint_runtime", "control_plane", "policy_engine", "endpoint_queue", "provider", "derived", "demo"]),
  reasons: z.array(z.string().min(1).max(1000)).max(32),
  calculatedAt: z.string().datetime().optional(),
}).strict();

const heartbeatSemanticSnapshotSchema = z.object({
  authorityVersion: z.string().min(1).max(40),
  authorityBundleSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  truth: z.object({
    schemaVersion: z.literal("1.1"),
    localRuntime: heartbeatOperationalTruthSchema,
    centralSync: heartbeatOperationalTruthSchema,
    policy: heartbeatOperationalTruthSchema,
    queue: heartbeatOperationalTruthSchema,
    provider: heartbeatOperationalTruthSchema,
    generatedAt: z.string().datetime().optional(),
  }).strict(),
  health: z.object({
    schemaVersion: z.literal("1.0"),
    protectionPosture: heartbeatHealthScoreSchema,
    runtimeHealth: heartbeatHealthScoreSchema,
  }).strict(),
  privacy: z.object({
    schemaVersion: z.literal("1.1"),
    evidenceSnapshotsEnabled: z.boolean(),
    evidenceCaptureScope: z.string().min(1).max(160),
    attendedRemoteSupportAvailable: z.boolean(),
    clipboardMetadataEnabled: z.boolean(),
    foregroundApplicationMetadataEnabled: z.boolean(),
    rawContentCollection: z.boolean(),
  }).strict(),
}).strict();

const usbDeviceInventoryV1Schema = z.object({
  schemaVersion: z.literal("1.0"),
  observedAt: z.string().datetime(),
  provider: z.literal("windows_device_inventory"),
  fidelity: z.literal("bounded_reconciliation"),
  devices: z.array(z.object({
    deviceHash: z.string().regex(/^[a-f0-9]{64}$/i),
    vendorId: z.string().min(1).max(16).optional(),
    productId: z.string().min(1).max(16).optional(),
    label: z.string().min(1).max(256),
    deviceClass: z.string().min(1).max(128),
    isStorage: z.boolean(),
    approved: z.boolean(),
    connected: z.boolean(),
    effectiveAccess: z.string().min(1).max(80),
    lastSeenAt: z.string().datetime(),
  }).strict()).max(32),
}).strict();

export const agentHeartbeatSchema = z.object({
  schemaVersion: z.enum(["1.0", "1.1", "1.2", "1.3"]),
  heartbeatId: z.string().min(8).max(200),
  observedAt: z.string().datetime(),
  agent: z.object({
    version: z.string().min(1).max(60),
    uptimeSeconds: z.number().int().nonnegative().max(315_576_000),
    restartCount: z.number().int().nonnegative().max(1_000_000),
    capabilities: z.array(agentCapabilityIdSchema).max(64).optional(),
  }).strict(),
  resources: z.object({
    cpuPercent: z.number().min(0).max(100),
    memoryBytes: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    adaptiveMode: z.string().min(1).max(40).optional(),
    queueUtilizationPercent: z.number().int().min(0).max(100).optional(),
  }).strict(),
  policy: z.object({
    id: z.string().min(1).max(200),
    version: z.string().min(1).max(60),
    state: z.enum(["acknowledged", "pending", "failed"]),
  }).strict(),
  telemetry: z.object({
    queueDepth: z.number().int().nonnegative().max(1_000_000),
    lastEventAt: z.string().datetime().optional(),
  }).strict(),
  integrity: z.object({
    state: agentIntegrityStateSchema,
    queueHeadHash: z.string().min(16).max(256).optional(),
  }).strict(),
  clock: z.object({
    skewSeconds: z.number().int().min(-86_400).max(86_400),
  }).strict(),
  sensors: z.array(agentHeartbeatSensorSchema).min(1).max(64),
  enterprise: agentEnterpriseHeartbeatSchema.optional(),
  endpointOperations: z.object({
    deviceHealthScore: z.number().int().min(0).max(100),
    deviceHealthState: z.string().min(1).max(80),
    appHealthState: z.string().min(1).max(80),
    patchState: z.string().min(1).max(80),
    missingSecurityUpdates: z.number().int().nonnegative().max(1_000_000).optional(),
    softwareDriftCount: z.number().int().nonnegative().max(1_000_000).optional(),
    selfHealingState: z.string().min(1).max(80),
    selfHealingSuccesses24h: z.number().int().nonnegative().max(1_000_000),
  }).strict().optional(),
  sessionPresence: z.array(endpointSessionPresenceSchema).max(128).optional(),
  usbInventory: usbDeviceInventoryV1Schema.optional(),
  semantics: heartbeatSemanticSnapshotSchema.optional(),
  lastError: z.string().max(2000).nullable().optional(),
}).strict();

export const agentEventSchema = telemetryEventBaseSchema.partial({
  tenantId: true,
  organizationId: true,
  environmentId: true,
}).superRefine((value, context) => {
  const generation = value.metadata.nativeProcessCreationTime100ns;
  if (generation !== undefined &&
    (typeof generation !== "string" || !/^[1-9][0-9]{0,19}$/.test(generation) || BigInt(generation) > BigInt("18446744073709551615"))) {
    context.addIssue({ code: "custom", path: ["metadata", "nativeProcessCreationTime100ns"], message: "Native process creation time must be an exact decimal uint64 string." });
  }
  if (value.eventType === "file_write_access" &&
    (!/^windows-sid-sha256:[a-f0-9]{64}$/.test(value.userId ?? "") ||
      value.metadata.actorAttribution !== "native_audit_subject_sid" || value.metadata.auditEventId !== 4663 ||
      value.metadata.observationMode !== "native_audit_record" || value.truthState !== "partial" ||
      !["security_principal", "system", "service"].includes(String(value.metadata.actorKind)) ||
      typeof value.metadata.auditRecordId !== "string" || !/^[1-9][0-9]*$/.test(value.metadata.auditRecordId) ||
      value.metadata.objectType !== "file_system_object" || value.metadata.pathStoredAsHash !== true ||
      value.metadata.rawFileContentCollected !== false || value.metadata.rawSubjectSidCollected !== false)) {
    context.addIssue({ code: "custom", path: ["metadata"], message: "Native file write access requires bounded, partial Windows audit subject evidence." });
  }
  const forbidden = findPrivacyProhibitedTelemetryField(value);
  if (forbidden) {
    context.addIssue({
      code: "custom",
      message: `Privacy-prohibited field detected: ${forbidden}.`,
    });
  }
  if (value.source !== "insideer-eye-endpoint-agent") {
    context.addIssue({ code: "custom", path: ["source"], message: "Only live endpoint Agent events are accepted." });
  }
  if (value.truthState === "simulated" && !value.simulatedScenarioId?.trim()) {
    context.addIssue({ code: "custom", path: ["truthState"], message: "Simulated Agent telemetry is disabled unless it carries an explicit simulatedScenarioId." });
  }
  if (value.eventType === "detection_evidence" && !value.detectionEvidence) {
    context.addIssue({ code: "custom", path: ["detectionEvidence"], message: "A detection_evidence event requires DetectionEvidenceV1." });
  }
  if (value.eventType !== "detection_evidence" && value.detectionEvidence) {
    context.addIssue({ code: "custom", path: ["detectionEvidence"], message: "DetectionEvidenceV1 is accepted only on detection_evidence events." });
  }
});

export const agentEventBatchSchema = z.object({
  schemaVersion: z.literal("1.0"),
  batchId: z.string().min(8).max(200),
  observedAt: z.string().datetime(),
  events: z.array(z.unknown()).min(1).max(100),
}).strict();

export const agentCommandAcknowledgementSchema = z.object({
  schemaVersion: z.literal("1.0"),
  state: z.enum(["received", "running", "rejected"]),
  observedAt: z.string().datetime(),
  reason: z.string().trim().min(3).max(2000).optional(),
  version: z.number().int().positive(),
}).strict().superRefine((value, context) => {
  if (value.state === "rejected" && !value.reason) {
    context.addIssue({ code: "custom", path: ["reason"], message: "A rejection reason is required." });
  }
});

const commandResultDetailsSchema = z.record(z.string().max(120), agentJsonValueSchema);

export const agentCommandResultSchema = z.object({
  schemaVersion: z.literal("1.0"),
  state: z.enum(["completed", "failed"]),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime(),
  summary: z.string().trim().min(3).max(2000),
  details: commandResultDetailsSchema,
  evidence: z.object({
    integrityHash: z.string().min(16).max(256),
    observedAt: z.string().datetime(),
  }).strict(),
  receipt: z.object({
    schemaVersion: z.string().min(1).max(20),
    commandId: z.string().min(8).max(200),
    commandType: z.string().min(1).max(120),
    agentReceivedAt: z.string().datetime(),
    executionStartedAt: z.string().datetime(),
    verificationObservedAt: z.string().datetime(),
    verificationState: z.string().min(1).max(120),
    targetVerified: z.boolean(),
    rollbackAvailable: z.boolean(),
    rollbackCommand: z.string().max(120).optional(),
  }).strict(),
  version: z.number().int().positive(),
}).strict();

export const agentRouteParamsSchema = z.object({ agentId: z.string().min(8).max(200) });
export const agentCommandRouteParamsSchema = z.object({
  agentId: z.string().min(8).max(200).optional(),
  commandId: z.string().min(8).max(200),
});
export const agentCommandPollQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(25).default(10),
  after: z.string().datetime().optional(),
});
export const agentCommandWaitQuerySchema = z.object({
  timeoutSeconds: z.coerce.number().int().min(5).max(55).default(25),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

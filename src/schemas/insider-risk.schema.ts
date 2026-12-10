import { z } from "zod";

import { validateDetectionEvidenceV1 } from "@/lib/detection-evidence-v1";
import { supportedTelemetryEventSchemaVersions } from "@/types/telemetry-contract";
import type { DetectionEvidenceV1 } from "@/types/detection-evidence";

import {
  responseActionStates,
  responseActionTypes,
  telemetryEventTypes,
  type TelemetryJsonValue,
} from "@/types/insider-risk";

const scopeSchema = z.object({
  tenantId: z.string().min(1),
  organizationId: z.string().min(1),
  environmentId: z.string().min(1),
});

const metadataValueSchema: z.ZodType<TelemetryJsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(metadataValueSchema).max(256),
    z.record(z.string().max(120), metadataValueSchema),
  ]),
);

export const detectionEvidenceV1Schema = z
  .unknown()
  .superRefine((value, context) => {
    const result = validateDetectionEvidenceV1(value);
    if (!result.ok) context.addIssue({ code: "custom", message: result.error.message });
  })
  .transform((value) => value as DetectionEvidenceV1);

const fileSchema = z
  .object({
    name: z.string().max(260).optional(),
    extension: z.string().max(32).optional(),
    pathHash: z.string().max(256).optional(),
    sha256: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
    classification: z.enum(["public", "internal", "confidential", "restricted"]).optional(),
    sizeBytes: z.number().int().nonnegative().optional(),
  })
  .strict();

const destinationSchema = z
  .object({
    domain: z.string().max(253).optional(),
    ip: z.string().max(64).optional(),
    localIp: z.string().max(64).optional(),
    localPort: z.number().int().min(0).max(65535).optional(),
    remotePort: z.number().int().min(0).max(65535).optional(),
    protocol: z.string().max(16).optional(),
    direction: z.string().max(24).optional(),
    addressScope: z.string().max(32).optional(),
    category: z.string().max(120).optional(),
    approved: z.boolean().optional(),
  })
  .strict();

const processSchema = z
  .object({
    entityId: z.string().max(256).optional(),
    parentEntityId: z.string().max(256).optional(),
    processInstanceKey: z.string().max(256).optional(),
    parentPid: z.number().int().positive().optional(),
    startedAtEpochSeconds: z.number().int().nonnegative().optional(),
    name: z.string().max(260).optional(),
    pid: z.number().int().positive().optional(),
    pathHash: z.string().max(256).optional(),
    sha256: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
    parentName: z.string().max(260).optional(),
    commandCategory: z.string().max(120).optional(),
    privileged: z.boolean().optional(),
    signatureStatus: z.string().max(80).optional(),
    publisher: z.string().max(260).optional(),
    userSidHash: z.string().max(256).optional(),
    sessionId: z.number().int().nonnegative().optional(),
    foreground: z.boolean().optional(),
  })
  .strict();

const usbSchema = z
  .object({
    deviceIdHash: z.string().max(256).optional(),
    vendor: z.string().max(120).optional(),
    product: z.string().max(120).optional(),
    serialHash: z.string().max(256).optional(),
    mountHash: z.string().max(256).optional(),
    deviceClass: z.string().max(120).optional(),
    isStorage: z.boolean().optional(),
    approved: z.boolean().optional(),
  })
  .strict();

const behaviorContextV1Schema = z
  .object({
    schemaVersion: z.literal("1.0"),
    provider: z.string().min(1).max(160),
    truthClass: z.enum([
      "AUTHORITATIVE_CURRENT",
      "AUTHORITATIVE_EVENT",
      "OBSERVED",
      "CORRELATED",
      "INFERRED",
      "UNAVAILABLE",
    ]),
    temporalClass: z.enum(["CURRENT", "HISTORY"]),
    operation: z.string().min(1).max(120),
    operationSemantics: z.enum(["EXACT_TRANSFER", "CORRELATED_TRANSFER", "MOVE_RENAME", "OBSERVED_WRITE", "AUDITED_ACCESS_USED", "UNKNOWN"]),
    pathExposure: z.enum(["RAW_AUTHORIZED_PATH", "REDACTED_PATH", "HASHED_PATH", "CLASSIFICATION_ONLY"]),
    sourcePathHash: z.string().max(256).optional(),
    destinationPathHash: z.string().max(256).optional(),
    fileIdentity: z
      .object({
        volumeIdentityHash: z.string().max(256).optional(),
        nativeFileIdHash: z.string().max(256).optional(),
        sha256: z
          .string()
          .regex(/^[a-fA-F0-9]{64}$/)
          .optional(),
        sizeBytes: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    originEvidence: z
      .object({
        source: z.string().min(1).max(160),
        internetOriginMetadata: z.boolean(),
        zoneId: z.number().int().min(0).max(100).optional(),
        rawUrlsCollected: z.boolean(),
      })
      .strict()
      .optional(),
    correlation: z
      .object({
        reasons: z.array(z.string().min(1).max(500)).max(16),
        sourceEvidenceIds: z.array(z.string().min(1).max(256)).max(64),
        confidence: z.number().min(0).max(100).optional(),
      })
      .strict()
      .optional(),
    limitations: z.array(z.string().min(1).max(500)).max(16).default([]),
  })
  .strict();

export const telemetryEventBaseSchema = scopeSchema
  .extend({
    eventId: z.string().min(8).max(200),
    schemaVersion: z.enum(supportedTelemetryEventSchemaVersions).default("1.0"),
    agentSessionId: z.string().min(8).max(200).optional(),
    sourceSequenceNumber: z.number().int().nonnegative().optional(),
    observedMonotonicMs: z.number().int().nonnegative().optional(),
    transportSequence: z.number().int().nonnegative().optional(),
    deliveryPriority: z.enum(["P0", "P1", "P2", "P3"]).optional(),
    userId: z.string().min(1).max(200).optional(),
    deviceId: z.string().min(1).max(200).optional(),
    occurredAt: z.string().datetime(),
    source: z.string().min(1).max(120),
    eventType: z.enum(telemetryEventTypes),
    severity: z.enum(["informational", "low", "medium", "high", "critical"]),
    privacyClassification: z.enum(["operational", "personal", "sensitive", "restricted"]),
    truthState: z.enum(["provider_observed", "simulated", "delayed", "partial"]),
    correlationId: z.string().min(1).max(200),
    confidence: z.number().min(0).max(100),
    normalized: z
      .object({
        category: z.string().min(1).max(120),
        action: z.string().min(1).max(120),
        outcome: z.string().min(1).max(120),
        kind: z.string().min(1).max(120),
        producer: z.string().min(1).max(120),
        dataset: z.string().min(1).max(160),
      })
      .strict()
      .optional(),
    entityIds: z
      .object({
        device: z.string().max(256).optional(),
        user: z.string().max(256).optional(),
        process: z.string().max(256).optional(),
        parentProcess: z.string().max(256).optional(),
        file: z.string().max(256).optional(),
        destination: z.string().max(256).optional(),
        removableDevice: z.string().max(256).optional(),
      })
      .strict()
      .optional(),
    causality: z
      .object({
        id: z.string().min(1).max(256),
        rootProcessEntityId: z.string().max(256).optional(),
        parentEventId: z.string().max(256).optional(),
        depth: z.number().int().nonnegative().max(128),
        signalCount: z.number().int().nonnegative().max(100000),
        distinctCategories: z.number().int().nonnegative().max(128),
      })
      .strict()
      .optional(),
    mitre: z
      .array(
        z
          .object({
            techniqueId: z.string().min(1).max(40),
            techniqueName: z.string().min(1).max(240),
            tacticId: z.string().min(1).max(40),
            tacticName: z.string().min(1).max(160),
            confidence: z.number().min(0).max(100),
            evidenceBasis: z.string().min(1).max(1200),
          })
          .strict(),
      )
      .max(32)
      .optional(),
    process: processSchema.optional(),
    file: fileSchema.optional(),
    destination: destinationSchema.optional(),
    usb: usbSchema.optional(),
    behavior: behaviorContextV1Schema.optional(),
    dataVolumeBytes: z.number().int().nonnegative().optional(),
    policyId: z.string().max(200).optional(),
    simulatedScenarioId: z.string().max(200).optional(),
    detectionEvidence: detectionEvidenceV1Schema.optional(),
    metadata: z.record(z.string(), metadataValueSchema).default({}),
  })
  .strict();

export function findPrivacyProhibitedTelemetryField(value: unknown): string | undefined {
  const serialized = JSON.stringify(value).toLowerCase();
  return ["keystrokes", "screencontent", "screenshotdata", "rawfilecontent", "messagecontent"].find((forbidden) =>
    serialized.includes(`"${forbidden}"`),
  );
}

export const telemetryEventInputSchema = telemetryEventBaseSchema.superRefine((value, context) => {
  const forbidden = findPrivacyProhibitedTelemetryField(value);
  if (forbidden) {
    context.addIssue({
      code: "custom",
      message: `Privacy-prohibited field detected: ${forbidden}.`,
    });
  }
});

export const responseActionRequestSchema = z
  .object({
    type: z.enum(responseActionTypes),
    reason: z.string().trim().min(10).max(4000),
    target: z
      .object({
        type: z.enum(["user", "device", "domain", "process", "file"]),
        id: z.string().min(1).max(300),
      })
      .strict(),
    provider: z.string().min(1).max(120).default("simulated-response-provider"),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.type === "terminate_process") {
      context.addIssue({
        code: "custom",
        path: ["type"],
        message: "Terminate Process requires the governed endpoint exact-instance response workflow.",
      });
    }
  });

export const responseActionHumanTransitionSchema = z
  .object({
    state: z.enum(["approved", "rejected", "sent", "rolled_back"]),
    reason: z.string().trim().min(3).max(4000),
    version: z.number().int().positive(),
  })
  .strict();

export const providerResultSchema = z
  .object({
    state: z.enum(["acknowledged", "executed", "failed"]),
    commandId: z.string().min(1).max(300),
    result: z.string().min(1).max(4000),
    failureReason: z.string().max(4000).optional(),
    evidence: z
      .object({
        title: z.string().min(1).max(300),
        summary: z.string().min(1).max(4000),
        integrityHash: z.string().min(16).max(256),
        observedAt: z.string().datetime(),
      })
      .strict()
      .optional(),
    version: z.number().int().positive(),
  })
  .strict();

export const verificationRequestSchema = z
  .object({
    verified: z.boolean(),
    summary: z.string().min(3).max(4000),
    evidenceIds: z.array(z.string().min(1)).min(1),
    version: z.number().int().positive(),
  })
  .strict();

export const responseActionRouteParamsSchema = z.object({
  actionId: z.string().min(1).max(200),
});

export const incidentResponseRouteParamsSchema = z.object({
  incidentId: z.string().min(1).max(200),
});

export const responseActionStateSchema = z.enum(responseActionStates);

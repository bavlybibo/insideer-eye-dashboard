import { findPrivacyProhibitedTelemetryField, telemetryEventBaseSchema } from "@/schemas/insider-risk.schema";

/** Ingestion evidence assertions shared by all endpoint platforms. */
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
      typeof value.metadata.auditRecordId !== "string" || !/^[1-9][0-9]{0,19}$/.test(value.metadata.auditRecordId) ||
      BigInt(value.metadata.auditRecordId) > BigInt("18446744073709551615") ||
      typeof value.metadata.accessMask !== "number" || !Number.isInteger(value.metadata.accessMask) ||
      value.metadata.accessMask < 0 || value.metadata.accessMask > 0xffffffff || (value.metadata.accessMask & 0x6) === 0 ||
      typeof value.metadata.observedProcessId !== "number" || !Number.isInteger(value.metadata.observedProcessId) ||
      value.metadata.observedProcessId <= 0 || value.metadata.observedProcessId > 0xffffffff ||
      !/^[a-f0-9]{64}$/.test(value.file?.pathHash ?? "") || value.behavior?.operationSemantics !== "AUDITED_ACCESS_USED" ||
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

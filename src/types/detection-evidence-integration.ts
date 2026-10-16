import type { DetectionEvidenceRecord } from "@/types/detection-evidence";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

export type DetectionEvidenceIngestionGroup = {
  record: DetectionEvidenceRecord;
  sourceEvent: NormalizedTelemetryEvent;
  evidenceEvent: NormalizedTelemetryEvent;
  alertEvent: NormalizedTelemetryEvent;
};

export type DetectionEvidenceReadModel = {
  alert: NormalizedTelemetryEvent;
  evidence: DetectionEvidenceRecord;
  sourceEvent: NormalizedTelemetryEvent;
  governedArtifactIds: string[];
};

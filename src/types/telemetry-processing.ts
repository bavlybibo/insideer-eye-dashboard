import type { EntityScope } from "@/types/tenancy";

export type TelemetryProcessingState =
  | "pending"
  | "processing"
  | "processed"
  | "retryable_failure"
  | "permanent_rejection"
  | "legacy_unknown";

export type TelemetryProcessingRecord = EntityScope & {
  eventId: string;
  state: TelemetryProcessingState;
  attemptCount: number;
  lastErrorCode?: string;
  lastErrorDetail?: string;
  lastAttemptAt?: string;
  processedAt?: string;
  processingToken?: string;
  processingLeaseUntil?: string;
  updatedAt: string;
};

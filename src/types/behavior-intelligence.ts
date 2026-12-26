export type BehaviorAnalysisView = {
  id: string;
  state: string;
  user_id: string;
  analysis_date: string;
  updated_at: string;
  record: {
    provenance?:
      | "native_telemetry"
      | "controlled_native_telemetry"
      | "controlled_test_input"
      | "controlled_replay"
      | "experimental_native_window";
    window?: { startUtc: string; endUtc: string; deviceId: string };
    availableAt?: string;
    productionAlertSuppressed?: boolean;
    activity?: {
      timeline: { at: string; logon_events: number; file_events: number; device_events: number }[];
      events: { eventId: string; eventType: string; occurredAt: string; category: string; deviceId: string }[];
    };
    activityEventCount?: number;
    activityEventsTruncated?: boolean;
    userId?: string;
    date?: string;
    endpointIds?: string[];
    evidenceIds?: string[];
    evidenceCount?: number;
    evidenceTruncated?: boolean;
    coverage?: Record<string, string>;
    observedCounts?: Record<string, number>;
    limitations?: string[];
    uncertainty?: string;
    prediction?: {
      rawScore: number;
      threshold: number;
      alert: boolean;
      experimentalThresholdExceeded?: boolean;
      engineVersion: string;
      scoreMeaning: string;
      modelSha256: string;
      vectorSha256?: string;
    };
    features?: {
      status: string;
      historyRows: number;
      historyCoverageGaps?: string[];
      historyStatus?: string;
      historyDates?: string[];
      vector?: number[];
      vectorSha256?: string;
      experimentalHistorySelection?: string;
      missing?: string[];
    };
    failure?: { reason: string; at: string };
  };
};
export type BehaviorWorkspaceView = {
  status: "available" | "unavailable";
  reason?: string;
  model: {
    id: string;
    modelSha256: string;
    runSha256: string;
    schemaSha256: string;
    threshold: number;
    enabled: boolean;
    configured: boolean;
    analysisEnabled: boolean;
  };
  analyses: BehaviorAnalysisView[];
  bindings: { device_id: string; local_actor: string; user_id: string; verified_by: string }[];
  actors?: {
    deviceId: string;
    localActor: string;
    eventId: string;
    provider: string;
    occurredAt: string;
    actorKind?: string;
  }[];
  coverage?: {
    deviceId: string;
    userId: string;
    category: string;
    state: string;
    startUtc: string;
    endUtc: string;
    provider?: string;
    scopeHash?: string;
  }[];
  reviews: {
    id: string;
    analysis_id: string;
    reviewer_id: string;
    disposition: string;
    note: string;
    created_at: string;
  }[];
  endpoints: {
    id: string;
    deviceId: string;
    platform: string;
    hostname?: string;
    collection?: { id: string; state: string; coverage: string }[];
    status: string;
    lastHeartbeatAt?: string;
    telemetryState: string;
  }[];
};

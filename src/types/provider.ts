export type ProviderMode = "demo" | "api";

export type DataFreshnessKind = "simulated" | "observed";

export type ProviderRuntimeMetadata = {
  providerMode: ProviderMode;
  providerLabel: string;
  externalServiceConnected: boolean;
  dataFreshnessKind: DataFreshnessKind;
};

export type ExternalServiceState =
  | "connected"
  | "connecting"
  | "degraded"
  | "unavailable"
  | "disabled"
  | "not_configured"
  | "not_licensed"
  | "rate_limited";

export type FeatureAvailability = {
  featureEnabled: boolean;
  serviceConfigured: boolean;
  serviceState: ExternalServiceState;
  capabilities: string[];
  permitted: boolean;
};

export type ControlPlaneServiceSummary = {
  mode: "demo" | "development" | "qualification" | "staging" | "production" | "unknown";
  coreStatus: "operational" | "degraded" | "unavailable";
  externalServicesConnected: number;
  externalServicesDegraded: number;
  externalServicesUnavailable: number;
  lastUpdatedAt: string;
  label: string;
};

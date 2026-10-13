export type DataTruthState =
  | "live"
  | "cached"
  | "delayed"
  | "degraded"
  | "unavailable"
  | "demo"
  | "simulated"
  | "inferred";

export type EvidenceTruthClass =
  | "AUTHORITATIVE_CURRENT_STATE"
  | "AUTHORITATIVE_EVENT_HISTORY"
  | "CORRELATED"
  | "DERIVED"
  | "UNAVAILABLE";

export type TruthfulOperationalValue<T> = {
  value?: T;
  state: DataTruthState;
  source: string;
  calculatedAt?: string;
  observedAt?: string;
  confidence?: number;
  completeness?: number;
  scope?: string;
  tenantId?: string;
  environmentId?: string;
  providerIds?: readonly string[];
  detail?: string;
  truthClass?: EvidenceTruthClass;
};

export function hasConfirmedValue<T>(item: TruthfulOperationalValue<T>): item is TruthfulOperationalValue<T> & { value: T } {
  return item.value !== undefined && item.state !== "unavailable";
}

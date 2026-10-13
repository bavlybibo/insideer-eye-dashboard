export type DataAvailabilityState =
  | "observed-zero"
  | "no-results"
  | "unknown"
  | "no-data-window"
  | "not-collected"
  | "provider-unavailable"
  | "permission-denied"
  | "not-configured"
  | "loading"
  | "error";

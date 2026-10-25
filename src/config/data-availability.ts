import type { DataAvailabilityState } from "@/types/data-availability";

export const DATA_AVAILABILITY = {
  "observed-zero": {
    label: "0 observed",
    detail: "The source was available, the requested coverage is complete, and zero records were observed.",
  },
  "no-results": {
    label: "No matching results",
    detail: "Records exist or the source was queried, but none match the current filters. This is not a zero-observed claim.",
  },
  unknown: {
    label: "Source state unknown",
    detail: "The caller did not establish enough source evidence to claim zero, complete, or unavailable data.",
  },
  "no-data-window": {
    label: "No data in window",
    detail: "The source is available, but no matching observations exist in the selected time window.",
  },
  "not-collected": {
    label: "Not collected",
    detail: "No authoritative collection source is currently supplying this data.",
  },
  "provider-unavailable": {
    label: "Unavailable",
    detail: "The configured provider cannot currently be reached or cannot return evidence.",
  },
  "permission-denied": {
    label: "Permission denied",
    detail: "The signed-in operator is not allowed to read this evidence.",
  },
  "not-configured": {
    label: "Not configured",
    detail: "A required provider or integration has not been configured.",
  },
  loading: {
    label: "Loading",
    detail: "Evidence is still being resolved.",
  },
  error: {
    label: "Error",
    detail: "Evidence could not be resolved because the source returned an error.",
  },
} as const satisfies Record<DataAvailabilityState, { label: string; detail: string }>;

export type SupportCursorContinuity = "continuous" | "snapshot_required";
export type SupportCursorResetReason = "initial_snapshot" | "malformed_cursor" | "expired_cursor" | "future_cursor";

export type SupportCursorDecision = {
  continuity: SupportCursorContinuity;
  cursor: number;
  resetReason?: SupportCursorResetReason;
};

export function normalizeSupportCursor(raw: string): number | undefined {
  if (!/^\d+$/u.test(raw.trim())) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function classifySupportCursor(input: {
  requested: string;
  minimumRetained: number | null;
  maximumRetained: number | null;
}): SupportCursorDecision {
  const requested = normalizeSupportCursor(input.requested);
  const high = Math.max(0, input.maximumRetained ?? 0);
  if (requested === undefined) return { continuity: "snapshot_required", cursor: high, resetReason: "malformed_cursor" };
  if (requested === 0 && high > 0) return { continuity: "snapshot_required", cursor: high, resetReason: "initial_snapshot" };
  if (requested > high) return { continuity: "snapshot_required", cursor: high, resetReason: "future_cursor" };
  const low = input.minimumRetained;
  if (low === null && requested < high) {
    return { continuity: "snapshot_required", cursor: high, resetReason: "expired_cursor" };
  }
  if (low !== null && requested < Math.max(0, low - 1)) {
    return { continuity: "snapshot_required", cursor: high, resetReason: "expired_cursor" };
  }
  return { continuity: "continuous", cursor: requested };
}

export function adaptiveSupportPollDelayMs(emptyPolls: number) {
  const delays = [250, 500, 1_000, 2_000] as const;
  return delays[Math.min(Math.max(0, emptyPolls), delays.length - 1)];
}

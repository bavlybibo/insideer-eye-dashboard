import { createHash } from "node:crypto";

export const behaviorModel = {
  id: "cert-time-endpoint-s42-xgboost-2.1.4",
  modelSha256: "5708b979154a3ad92570d073535411a53246d3391d0cfa74a1c8267fc099a708",
  runSha256: "254c4604e8e34f6862ad567da4aec810386468f7c2875924228a88411f3bab09",
  schemaSha256: "a0fb9c6e152422e61138fd804485ea8b069fec16dce2a6077bbb4d0fd7c08c7c",
  threshold: 0.9703136060237885,
  scoreMeaning: "raw_booster_predict_not_calibrated_probability",
  decisionUnit: "end_of_day_observed_user_day",
  qualification: "development_validation_only_test_not_evaluated",
} as const;
export const behaviorCategories = ["logon_events", "file_events", "device_events"] as const;
export type BehaviorCategory = (typeof behaviorCategories)[number];
export const behaviorFeatureNames = behaviorCategories
  .flatMap((name) =>
    ["", "_mean_prev30rows", "_std_prev30rows", "_z_prev30rows", "_cold"].map((suffix) => name + suffix),
  )
  .concat(["day_of_week", "weekend"]);
export type BehaviorScope = { tenantId: string; organizationId: string; environmentId: string };
export type DailyBehaviorRow = BehaviorScope & {
  userId: string;
  date: string;
  timezone: string;
  observed: boolean;
  closed: boolean;
  counts: Record<BehaviorCategory, number | null>;
  coverage: Record<BehaviorCategory, "complete" | "partial" | "unsupported" | "missing">;
  endpointIds: string[];
  evidenceIds: string[];
};
function dateOf(value: string) {
  const date = new Date(value + "T00:00:00.000Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new Error("BEHAVIOR_INVALID_DATE");
  return date;
}
function sameSubject(a: DailyBehaviorRow, b: DailyBehaviorRow) {
  return (
    a.tenantId === b.tenantId &&
    a.organizationId === b.organizationId &&
    a.environmentId === b.environmentId &&
    a.userId === b.userId &&
    a.timezone === b.timezone
  );
}
/** next_stage.py endpoint semantics. No inference, identity encoding, or missing-to-zero conversion. */
export function calculateBehaviorFeatures(current: DailyBehaviorRow, rows: readonly DailyBehaviorRow[]) {
  const day = dateOf(current.date);
  if (
    !current.userId.trim() ||
    !current.timezone ||
    !current.tenantId ||
    !current.organizationId ||
    !current.environmentId
  )
    throw new Error("BEHAVIOR_SUBJECT_SCOPE_REQUIRED");
  const seen = new Set<string>();
  for (const row of rows) {
    dateOf(row.date);
    if (!sameSubject(current, row)) throw new Error("BEHAVIOR_HISTORY_SCOPE_MISMATCH");
    if (seen.has(row.date)) throw new Error("BEHAVIOR_DUPLICATE_USER_DAY");
    seen.add(row.date);
  }
  const history = rows
    .filter((row) => row.observed && row.date < current.date)
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .slice(-30);
  // Below five observed rows the frozen pipeline uses no historical values at all.
  // Retain their dates/gaps, but do not require unavailable values that cannot affect a cold vector.
  const cold = history.length < 5;
  const selected = [current, ...(cold ? [] : history)];
  const historyCoverageGaps = history.flatMap((row) =>
    behaviorCategories
      .filter((key) => row.coverage[key] !== "complete" || row.counts[key] === null)
      .map((key) => row.date + ":" + key + ":" + row.coverage[key]),
  );
  const missing = selected.flatMap((row) =>
    behaviorCategories
      .filter((key) => row.coverage[key] !== "complete" || row.counts[key] === null)
      .map((key) => row.date + ":" + key + ":" + row.coverage[key]),
  );
  if (!current.observed) return { status: "unobserved_day" as const, historyRows: history.length, missing };
  if ([current, ...history].some((row) => !row.closed))
    return { status: "day_not_closed" as const, historyRows: history.length, missing };
  if (missing.length) return { status: "missing_coverage" as const, historyRows: history.length, missing };
  for (const row of selected)
    for (const key of behaviorCategories)
      if (!Number.isSafeInteger(row.counts[key]) || Number(row.counts[key]) < 0)
        throw new Error("BEHAVIOR_INVALID_COUNT");
  const features: number[] = [];
  for (const key of behaviorCategories) {
    const value = Number(current.counts[key]);
    let mean = 0;
    let m2 = 0;
    if (!cold)
      for (const [i, row] of history.entries()) {
        const n = Number(row.counts[key]);
        const delta = n - mean;
        mean += delta / (i + 1);
        m2 += delta * (n - mean);
      }
    const sd = cold ? 0 : Math.sqrt(Math.max(0, m2 / (history.length - 1)));
    features.push(value, mean, sd, sd === 0 ? 0 : (value - mean) / sd, cold ? 1 : 0);
  }
  const weekday = (day.getUTCDay() + 6) % 7;
  features.push(weekday, weekday >= 5 ? 1 : 0);
  const vector = Float32Array.from(features);
  if (vector.length !== 17 || Array.from(vector).some((n) => !Number.isFinite(n)))
    throw new Error("BEHAVIOR_NONFINITE_VECTOR");
  const bytes = Buffer.alloc(68);
  vector.forEach((n, i) => bytes.writeFloatLE(n, i * 4));
  return {
    status: "ready" as const,
    vector: Array.from(vector),
    vectorSha256: createHash("sha256").update(bytes).digest("hex"),
    historyRows: history.length,
    historyCoverageGaps,
    historyStatus: cold ? ("insufficient_history" as const) : ("established" as const),
    historyDates: history.map((row) => row.date),
    missing,
  };
}
export function verifyBehaviorSchema(columns: readonly string[], declaredHash: string) {
  const canonical = "[" + columns.map((c) => JSON.stringify(c)).join(", ") + "]";
  const hash = createHash("sha256").update(canonical).digest("hex");
  if (
    hash !== declaredHash ||
    hash !== behaviorModel.schemaSha256 ||
    columns.join("\0") !== behaviorFeatureNames.join("\0")
  )
    throw new Error("BEHAVIOR_MODEL_SCHEMA_MISMATCH");
  return hash;
}

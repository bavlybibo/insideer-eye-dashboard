import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

export function analysisHref(id: string) {
  return `/behavior-intelligence?analysis=${encodeURIComponent(id)}`;
}

export function summarizeBehaviorReview(data: BehaviorWorkspaceView) {
  const latestReview = new Map<string, BehaviorWorkspaceView["reviews"][number]>();
  for (const review of data.reviews) {
    const previous = latestReview.get(review.analysis_id);
    if (!previous || review.created_at > previous.created_at) latestReview.set(review.analysis_id, review);
  }
  const completed = data.analyses.filter(
    (row) =>
      row.state === "completed" &&
      typeof row.record.prediction?.rawScore === "number" &&
      Number.isFinite(row.record.prediction.rawScore),
  );
  const native = completed.filter((row) => row.record.provenance === "native_telemetry");
  const signals = native.filter((row) => row.record.prediction?.alert === true);
  return {
    native,
    controlled: completed.filter((row) =>
      ["controlled_test_input", "controlled_replay", "controlled_native_telemetry"].includes(
        row.record.provenance ?? "",
      ),
    ),
    signals,
    needsReview: signals.filter((row) => latestReview.get(row.id)?.disposition !== "benign_anomaly"),
    blocked: data.analyses.filter((row) => row.state === "blocked" || row.state === "failed"),
    // Unlabeled historical records are never silently promoted to native evidence.
    unattributed: completed.filter(
      (row) =>
        !["native_telemetry", "controlled_test_input", "controlled_replay", "controlled_native_telemetry"].includes(
          row.record.provenance ?? "",
        ),
    ),
  };
}

export function selectBehaviorAnalysis(
  rows: BehaviorAnalysisView[],
  selectedId: string,
  query: string,
  context: { userId?: string; endpointId?: string } = {},
) {
  const text = query.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (!context.userId || row.user_id === context.userId) &&
      (!context.endpointId || row.record.endpointIds?.includes(context.endpointId)) &&
      `${row.user_id} ${row.analysis_date} ${row.state}`.toLowerCase().includes(text),
  );
  return { visible, current: visible.find((row) => row.id === selectedId) ?? visible[0] };
}

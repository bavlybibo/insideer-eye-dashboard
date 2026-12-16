import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

export function analysisHref(id: string) {
  return `/behavior-intelligence?analysis=${encodeURIComponent(id)}`;
}

export function isWindowExperiment(row: BehaviorAnalysisView) {
  return row.record.provenance === "experimental_native_window";
}

export function analysisEndpoints(row: BehaviorAnalysisView) {
  return [...new Set([...(row.record.endpointIds ?? []), ...(row.record.window ? [row.record.window.deviceId] : [])])];
}

export function analysisInterval(row: BehaviorAnalysisView) {
  const window = row.record.window;
  return window
    ? `${window.startUtc.replace("T", " ").replace("Z", " UTC")} → ${window.endUtc.replace("T", " ").replace("Z", " UTC")}`
    : `${row.analysis_date} · closed UTC day`;
}

export function analysisDecision(row: BehaviorAnalysisView) {
  const prediction = row.record.prediction;
  if (!prediction) return "Not scored";
  if (isWindowExperiment(row)) {
    return prediction.experimentalThresholdExceeded === true
      ? "Experiment above threshold · no production alert"
      : prediction.experimentalThresholdExceeded === false
        ? "Experiment below threshold · no production alert"
        : "Experiment scored · no production alert";
  }
  return prediction.alert ? "Review signal" : "Below threshold";
}

// Rows arrive newest first. Keep distinct provenance, all experimental windows
// and every completed result. Suppress only superseded blocked preparations.
export function currentPreparations(rows: BehaviorAnalysisView[]) {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (isWindowExperiment(row)) return true;
    const key = JSON.stringify([row.user_id, row.analysis_date, row.record.provenance]);
    if (row.state === "blocked" && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
    experimental: completed.filter(isWindowExperiment),
    controlled: completed.filter((row) =>
      ["controlled_test_input", "controlled_replay", "controlled_native_telemetry"].includes(
        row.record.provenance ?? "",
      ),
    ),
    signals,
    needsReview: signals.filter((row) => latestReview.get(row.id)?.disposition !== "benign_anomaly"),
    blocked: currentPreparations(data.analyses).filter((row) => row.state === "blocked" || row.state === "failed"),
    // Unlabeled historical records are never silently promoted to native evidence.
    unattributed: completed.filter(
      (row) =>
        ![
          "native_telemetry",
          "controlled_test_input",
          "controlled_replay",
          "controlled_native_telemetry",
          "experimental_native_window",
        ].includes(row.record.provenance ?? ""),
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
      (!context.endpointId || analysisEndpoints(row).includes(context.endpointId)) &&
      `${row.user_id} ${row.analysis_date} ${row.state} ${row.record.provenance ?? ""} ${analysisEndpoints(row).join(" ")} ${row.record.window?.startUtc ?? ""} ${row.record.window?.endUtc ?? ""}`
        .toLowerCase()
        .includes(text),
  );
  return { visible, current: visible.find((row) => row.id === selectedId) ?? visible[0] };
}

export function behaviorWorkspaceMetrics(data?: BehaviorWorkspaceView) {
  const scored = (data?.analyses ?? []).filter(
    (row) => row.state === "completed" && Number.isFinite(row.record.prediction?.rawScore),
  );
  return {
    monitored: new Set(data?.bindings.map((binding) => binding.user_id)).size,
    analyzed: new Set(scored.filter((row) => row.record.provenance === "native_telemetry").map((row) => row.user_id)).size,
    experiments: scored.filter(isWindowExperiment).length,
    signals: scored.filter(
      (row) => row.record.provenance === "native_telemetry" && row.record.prediction?.alert === true,
    ).length,
    observed: data?.actors
      ? new Set(data.actors.map((actor) => JSON.stringify([actor.deviceId, actor.localActor]))).size
      : undefined,
  };
}

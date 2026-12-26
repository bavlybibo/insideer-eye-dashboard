import { Clock3 } from "lucide-react";
import { behaviorWorkspaceMetrics } from "./presentation";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

export const panel = "rounded-xl border border-border bg-card p-5 sm:p-6";
export const input =
  "min-h-10 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary";
export const action =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45";
export const score = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value.toFixed(6) : "Not scored";
export const label = (value: string) => value.replaceAll("_", " ");
export const behaviorSourceLabel = (provenance?: string) =>
  provenance === "experimental_native_window"
    ? "Native window experiment"
    : provenance === "controlled_native_telemetry"
      ? "Controlled native collection"
      : provenance === "native_telemetry"
        ? "Native telemetry"
        : provenance === "controlled_replay"
          ? "Controlled replay"
          : provenance === "controlled_test_input"
            ? "Controlled test input"
            : "Source unclassified";
export function Tag({ value }: { value: string }) {
  return (
    <span
      className={
        "inline-flex rounded border px-2 py-0.5 text-xs " +
        (value === "completed" || value === "complete"
          ? "border-success/30 text-success"
          : value === "failed" || value === "partial"
            ? "border-warning/40 text-warning"
            : "border-border text-muted-foreground")
      }
    >
      {label(value)}
    </span>
  );
}
export function HistoryChart({
  rows,
  selectedId,
  onSelect,
}: {
  rows: BehaviorAnalysisView[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const data = rows
    .filter(
      (r) =>
        r.state === "completed" &&
        typeof r.record.prediction?.rawScore === "number" &&
        Number.isFinite(r.record.prediction.rawScore),
    )
    .toSorted((a, b) => a.analysis_date.localeCompare(b.analysis_date));
  if (data.length < 2)
    return (
      <p className="behavior-history-note">
        <Clock3 className="size-4" aria-hidden="true" />
        History starts after two retained scores for this user. No trend is inferred yet.
      </p>
    );
  const first = Date.parse(data[0].analysis_date);
  const last = Date.parse(data.at(-1)!.analysis_date);
  const points = data.map((r) => [
    36 + ((Date.parse(r.analysis_date) - first) * 628) / Math.max(1, last - first),
    130 - Number(r.record.prediction?.rawScore) * 100,
  ]);
  const thresholds = data.flatMap((row, index) =>
    typeof row.record.prediction?.threshold === "number" && Number.isFinite(row.record.prediction.threshold)
      ? [[points[index][0], 130 - row.record.prediction.threshold * 100]]
      : [],
  );
  return (
    <figure className="mt-4">
      <svg
        viewBox="0 0 700 170"
        role="img"
        aria-label="Actual retained daily raw model scores, from zero to one. Dashed line shows recorded thresholds. Select a point to inspect an analysis."
        className="w-full text-primary"
      >
        <line x1="36" y1="130" x2="664" y2="130" stroke="currentColor" opacity=".2" />
        <polyline
          points={thresholds.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeDasharray="4 4"
          opacity=".5"
        />
        <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" />
        {points.map((p, i) => (
          <circle
            key={data[i].id}
            cx={p[0]}
            cy={p[1]}
            r={selectedId === data[i].id ? 5 : 3}
            fill="currentColor"
            role={onSelect ? "button" : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={`${data[i].analysis_date}: score ${score(data[i].record.prediction?.rawScore)}`}
            className={
              onSelect
                ? "cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                : undefined
            }
            onClick={() => onSelect?.(data[i].id)}
            onKeyDown={(event) => {
              if (onSelect && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                onSelect(data[i].id);
              }
            }}
          >
            <title>
              {data[i].analysis_date +
                ": " +
                score(data[i].record.prediction?.rawScore) +
                "; threshold " +
                score(data[i].record.prediction?.threshold)}
            </title>
          </circle>
        ))}
        <text x="8" y="34" fill="currentColor" fontSize="14">
          1.0
        </text>
        <text x="8" y="134" fill="currentColor" fontSize="14">
          0.0
        </text>
        <text x="36" y="155" fill="currentColor" fontSize="14">
          {data[0].analysis_date}
        </text>
        <text x="664" y="155" textAnchor="end" fill="currentColor" fontSize="14">
          {data.at(-1)?.analysis_date}
        </text>
      </svg>
      <figcaption className="text-xs leading-5 text-muted-foreground">
        Raw Booster.predict scores for this user. These are not calibrated probabilities. Missing dates remain absent;
        lines connect retained observations only. Select a point to inspect its evidence.
      </figcaption>
    </figure>
  );
}

export function BehaviorMetricsStrip({ data }: { data?: BehaviorWorkspaceView }) {
  const metrics = behaviorWorkspaceMetrics(data);
  return (
    <dl className="analyst-metric-strip">
      {[
        ["Monitored identities", metrics.monitored],
        ["Users with native daily scores", metrics.analyzed],
        ["Native daily review signals", metrics.signals],
      ].map(([title, value]) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>{data?.status === "available" ? value : "—"}</dd>
        </div>
      ))}
      <div>
        <dt>Observed endpoint actors</dt>
        <dd>{data?.status === "available" ? (metrics.observed ?? "Not supplied") : "—"}</dd>
        <p>{metrics.experiments} window {metrics.experiments === 1 ? "experiment" : "experiments"} · excluded from daily scores</p>
      </div>
    </dl>
  );
}

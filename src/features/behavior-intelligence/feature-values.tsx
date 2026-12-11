import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { BehaviorAnalysisView } from "@/types/behavior-intelligence";
import { behaviorCategories } from "./source-readiness";
import { label, Tag } from "./workspace-presentation";

// The frozen endpoint model's feature order. Display recorded values only.
const featureNames = behaviorCategories
  .flatMap((category) =>
    ["", "_mean_prev30rows", "_std_prev30rows", "_z_prev30rows", "_cold"].map((suffix) => category + suffix),
  )
  .concat(["day_of_week", "weekend"]);

export function BehaviorFeatureValues({ analysis }: { analysis: BehaviorAnalysisView }) {
  const features = analysis.record.features;
  const reportedNames = features && "names" in features && Array.isArray(features.names) ? features.names : undefined;
  const rows = (features?.vector ?? []).map((value, index) => ({
    index: index + 1,
    name:
      typeof reportedNames?.[index] === "string"
        ? label(reportedNames[index])
        : featureNames[index]
          ? label(featureNames[index])
          : `Feature ${index + 1}`,
    value,
  }));
  const columns: DataTableColumn<(typeof rows)[number]>[] = [
    { key: "index", header: "Index", cell: (row) => <span className="text-muted-foreground">{row.index}</span> },
    {
      key: "name",
      header: "Feature",
      priority: "primary",
      cell: (row) => <span className="break-words">{row.name}</span>,
    },
    {
      key: "value",
      header: "Recorded value",
      className: "text-right",
      cell: (row) => (
        <span className="font-mono tabular-nums">{Number.isFinite(row.value) ? String(row.value) : "Unavailable"}</span>
      ),
    },
  ];
  return (
    <details className="analyst-disclosure mt-4">
      <summary>
        Model input features{" "}
        <span className="text-xs font-normal text-muted-foreground">
          {features?.vector?.length ?? "No"} retained values
        </span>
      </summary>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Tag value={features?.status ?? "unavailable"} />
          <span>
            {features?.historyRows ?? "Unknown"} prior observed rows ·{" "}
            {label(features?.historyStatus ?? "history_unavailable")}
          </span>
        </div>
        {features?.historyStatus === "insufficient_history" ? (
          <p className="text-xs text-muted-foreground">
            Cold-start model inputs: recorded baseline zeros are model encodings; no historical baseline is established.
          </p>
        ) : null}
        {features?.vector?.length ? (
          <div className="max-h-80 overflow-auto">
            <DataTable
              rows={rows}
              columns={columns}
              getRowKey={(row) => String(row.index)}
              ariaLabel="Recorded feature values in frozen model input order"
              density="compact"
              showFieldbar={false}
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No feature vector retained for this analysis.</p>
        )}
        {features?.historyDates?.length ? (
          <p className="text-xs text-muted-foreground">History dates (UTC): {features.historyDates.join(", ")}</p>
        ) : null}
        {features?.experimentalHistorySelection ? (
          <p className="text-xs text-muted-foreground">
            Experiment history selection: {label(features.experimentalHistorySelection)}
          </p>
        ) : null}
      </div>
    </details>
  );
}

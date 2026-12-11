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
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Recorded feature values in frozen model input order</caption>
              <thead className="sticky top-0 bg-card text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3">
                    Index
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Feature
                  </th>
                  <th scope="col" className="py-2 text-right">
                    Recorded value
                  </th>
                </tr>
              </thead>
              <tbody>
                {features.vector.map((value, index) => (
                  <tr key={index} className="border-t border-border">
                    <td className="py-2 pr-3 text-muted-foreground">{index + 1}</td>
                    <th scope="row" className="break-words py-2 pr-3 font-normal">
                      {typeof reportedNames?.[index] === "string"
                        ? label(reportedNames[index])
                        : featureNames[index]
                          ? label(featureNames[index])
                          : `Feature ${index + 1}`}
                    </th>
                    <td className="py-2 text-right font-mono tabular-nums">
                      {Number.isFinite(value) ? String(value) : "Unavailable"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

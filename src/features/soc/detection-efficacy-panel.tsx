import { AlertTriangle, Gauge, ShieldCheck, Target } from "lucide-react";

import { DataTable } from "@/components/ui/data-table";
import { DataState } from "@/components/ui/data-state";
import type { DetectionEfficacyRun } from "@/types/detection-efficacy";

function metric(label: string, value: string, detail: string, Icon: typeof Target) {
  return (
    <div className="rounded-xl border border-border/70 bg-background/55 p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4" />{label}</div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

export function DetectionEfficacyPanel({ runs }: { runs: DetectionEfficacyRun[] }) {
  const latest = runs[0];
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">Detection efficacy evidence</h2>
          <p className="max-w-3xl text-xs text-muted-foreground">
            ATT&CK-grounded attack/benign corpus results. Synthetic replay measures analytic logic only; native sensor coverage and endpoint-to-alert latency require separate live evidence.
          </p>
        </div>
        {latest ? <span className="rounded-full border border-border/70 px-2.5 py-1 text-xs">{latest.evidenceMode.replaceAll("_", " ")} · {latest.verdict}</span> : null}
      </div>

      {latest ? (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {metric("Attack-case recall", `${latest.attackCaseRecallPercent.toFixed(1)}%`, `${latest.truePositiveCases} TP / ${latest.falseNegativeCases} FN`, Target)}
            {metric("Technique coverage", `${latest.techniqueCoveragePercent.toFixed(1)}%`, `${latest.knownGaps.length} ATT&CK technique gaps retained`, ShieldCheck)}
            {metric("Benign specificity", `${latest.benignSpecificityPercent.toFixed(1)}%`, `${latest.falsePositiveCases} unexpected benign alerts`, AlertTriangle)}
            {metric("Analytic p95", `${latest.p95AnalyticEvaluationMs.toFixed(2)} ms`, "In-process rule evaluation, not E2E latency", Gauge)}
          </div>
          {latest.knownGaps.length ? (
            <div className="rounded-xl border border-border/70 bg-background/40 p-4">
              <div className="text-xs font-medium">Current measured ATT&CK gaps</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {latest.knownGaps.map((gap) => <span className="rounded-md border border-border/70 px-2 py-1 font-mono text-xs" key={gap}>{gap}</span>)}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <DataState compact state="no-data-window" title="No efficacy evidence retained" description="Run the RC17 detection efficacy qualification and upload its signed/hash-bound report." />
      )}

      <DataTable<DetectionEfficacyRun>
        ariaLabel="Detection efficacy runs"
        columns={[
          { key: "finished", header: "Finished", cell: (run) => new Date(run.finishedAt).toLocaleString() },
          { key: "mode", header: "Evidence", cell: (run) => run.evidenceMode.replaceAll("_", " ") },
          { key: "corpus", header: "Corpus", cell: (run) => `${run.corpusId} · ${run.corpusVersion}` },
          { key: "recall", header: "Recall", cell: (run) => `${run.attackCaseRecallPercent.toFixed(1)}%` },
          { key: "coverage", header: "Technique", cell: (run) => `${run.techniqueCoveragePercent.toFixed(1)}%` },
          { key: "specificity", header: "Specificity", cell: (run) => `${run.benignSpecificityPercent.toFixed(1)}%` },
          { key: "fpr", header: "FP rate", cell: (run) => `${run.falsePositiveRatePercent.toFixed(1)}%` },
          { key: "p95", header: "p95", cell: (run) => `${run.p95AnalyticEvaluationMs.toFixed(2)}ms` },
          { key: "verdict", header: "Verdict", cell: (run) => run.verdict },
        ]}
        density="compact"
        emptyState={<DataState compact state="no-data-window" title="No efficacy runs" description="No ATT&CK-grounded evidence has been ingested for this scope." />}
        getRowKey={(run) => run.id}
        rows={runs}
        showFieldbar={false}
      />
    </div>
  );
}

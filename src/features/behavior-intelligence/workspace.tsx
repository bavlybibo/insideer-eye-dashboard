"use client";
import Link from "next/link";
import { BrainCircuit, Database, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

import { BehaviorAnalysisDetail } from "./analysis-detail";
import { BehaviorWorkspaceTools } from "./workspace-tools";
import { panel, input, score, Tag, behaviorSourceLabel } from "./workspace-presentation";
import { readBehaviorWorkspace, mutateBehaviorWorkspace } from "@/services/behavior-intelligence.client";
import { selectBehaviorAnalysis } from "./presentation";

export function BehaviorIntelligenceWorkspace({
  canAnalyze,
  canReview,
  canBind,
  initialAnalysisId = "",
  initialUserId = "",
  initialEndpointId = "",
}: {
  canAnalyze: boolean;
  canReview: boolean;
  canBind: boolean;
  initialAnalysisId?: string;
  initialUserId?: string;
  initialEndpointId?: string;
}) {
  const { environment } = useControlPlaneContext();
  const envRef = useRef(environment.id);
  envRef.current = environment.id;
  const [resource, setResource] = useState<{ env: string; data: BehaviorWorkspaceView } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(initialAnalysisId);
  const [query, setQuery] = useState("");
  const data = resource?.env === environment.id ? resource.data : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setNotice("");
    readBehaviorWorkspace(environment.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResource({ env: environment.id, data });
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setResource(null);
          setError(e instanceof Error ? e.message : "Unable to load behavior evidence.");
        }
      });
    return () => controller.abort();
  }, [environment.id, revision]);
  const analyses = data?.analyses ?? [];
  const { visible: visibleAnalyses, current } = selectBehaviorAnalysis(analyses, selected, query, {
    userId: initialUserId,
    endpointId: initialEndpointId,
  });
  const history = current ? analyses.filter((r) => r.user_id === current.user_id) : [];
  const columns: DataTableColumn<BehaviorAnalysisView>[] = [
    {
      key: "subject",
      header: "User / day",
      priority: "primary",
      cell: (row) => (
        <div>
          <button
            type="button"
            aria-label={`Inspect ${row.user_id} on ${row.analysis_date}`}
            aria-pressed={row.id === current?.id}
            className="max-w-64 truncate text-left font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => setSelected(row.id)}
          >
            {row.user_id}
          </button>
          <p className="mt-1 text-xs text-muted-foreground">
            {row.analysis_date} UTC · {behaviorSourceLabel(row.record.provenance)}
          </p>
        </div>
      ),
    },
    {
      key: "state",
      header: "State",
      cell: (row) => (
        <Tag value={row.state === "blocked" ? (row.record.features?.status ?? "missing_coverage") : row.state} />
      ),
    },
    {
      key: "score",
      header: "Raw score",
      cell: (row) => <span className="font-mono text-xs">{score(row.record.prediction?.rawScore)}</span>,
    },
    {
      key: "decision",
      header: "Decision",
      cell: (row) => (
        <span className="text-xs">
          {row.record.prediction ? (row.record.prediction.alert ? "Review signal" : "Below threshold") : "No decision"}
        </span>
      ),
    },
  ];
  async function mutate(body: Record<string, unknown>) {
    const scope = environment.id;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await mutateBehaviorWorkspace(scope, body);
      if (envRef.current === scope) {
        setNotice(
          body.operation === "review"
            ? "Analyst review retained. No endpoint action was issued."
            : "Operation recorded. Refreshing retained evidence.",
        );
        setRevision((r) => r + 1);
      }
    } catch (e) {
      if (envRef.current === scope) setError(e instanceof Error ? e.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setSelected(initialAnalysisId);
    setQuery("");
  }, [environment.id, initialAnalysisId]);
  const scored = analyses.filter((r) => r.state === "completed");
  const signals = scored.filter((r) => r.record.prediction?.alert === true);
  return (
    <PageContainer className="behavior-workspace space-y-5 pb-10">
      <header className="domain-header behavior-header">
        <div>
          <p className="analyst-eyebrow">
            <BrainCircuit className="size-4" />
            Behavior Intelligence
          </p>
          <h1 className="text-page-title">Understand the user-day.</h1>
          <p className="text-sm text-muted-foreground">
            Review daily behavior, its baseline, and the evidence behind each score.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-muted-foreground">{environment.name}</span>
          <Tag value={data ? (data.model.enabled ? "inference_enabled" : "inference_paused") : "unavailable"} />
          <button type="button" className="analyst-secondary-button" onClick={() => setRevision((r) => r + 1)}>
            Refresh evidence
          </button>
        </div>
      </header>
      {initialUserId || initialEndpointId ? (
        <div className="analyst-context-bar">
          <span>Investigation scope: {initialUserId ? `user ${initialUserId}` : `endpoint ${initialEndpointId}`}</span>
          <Link href="/behavior-intelligence">Clear investigation filter</Link>
        </div>
      ) : null}
      {initialAnalysisId && data?.status === "available" && !analyses.some((row) => row.id === initialAnalysisId) ? (
        <p role="status" className="analyst-warning">
          The requested analysis is outside the authorized retained view. No evidence from another scope is substituted.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="analyst-warning">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="analyst-notice">
          {notice}
        </p>
      ) : null}
      {!data && !error ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading scoped evidence…
        </p>
      ) : null}
      {data?.status === "unavailable" ? (
        <div className="analyst-warning">
          <Database className="size-4" />
          <strong>Evidence store unavailable.</strong>{" "}
          {data.reason === "schema_not_initialized"
            ? "Behavior Intelligence migration 49 is required."
            : "The source could not be read."}{" "}
          Missing data is not zero activity.
        </div>
      ) : null}
      <dl className="analyst-metric-strip">
        {[
          ["Retained user-days", analyses.length],
          ["Scored", scored.length],
          ["Review signals", signals.length],
        ].map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{data?.status === "available" ? value : "—"}</dd>
          </div>
        ))}
        <div>
          <dt>Identity bindings</dt>
          <dd>{data?.status === "available" ? data.bindings.length : "—"}</dd>
          <p>Endpoint actor → directory user</p>
        </div>
      </dl>
      {analyses.some((row) =>
        ["controlled_test_input", "controlled_replay", "controlled_native_telemetry"].includes(
          row.record.provenance ?? "",
        ),
      ) ? (
        <div role="note" className="behavior-controlled-note">
          <TriangleAlert className="size-4 shrink-0" />
          <p>
            <strong>Controlled evidence retained.</strong> Controlled test inputs and controlled replay are labeled by
            their recorded provenance. They do not establish native telemetry, complete native coverage or validated
            detections.
          </p>
        </div>
      ) : null}
      <div className="behavior-investigation-grid">
        <section className={panel + " behavior-queue"} aria-label="Analysis queue">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">User-day queue</h2>
            <span className="text-xs text-muted-foreground">{visibleAnalyses.length} shown</span>
          </div>
          <label className="mt-4 block">
            <span className="sr-only">Find analyses</span>
            <input
              type="search"
              className={input}
              placeholder="Find user, date, or state…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="mt-3">
            <DataTable
              rows={visibleAnalyses}
              columns={columns}
              getRowKey={(row) => row.id}
              getRowLabel={(row) => row.user_id}
              onRowClick={(row) => setSelected(row.id)}
              ariaLabel="End-of-day behavior analyses"
              showFieldbar={false}
              rowAriaSelected={(row) => row.id === current?.id}
              emptyState={
                <p className="py-6 text-sm text-muted-foreground">
                  {analyses.length
                    ? "No analyses match this search."
                    : data?.status === "available"
                      ? "No user-days retained. Verify actor identity and complete provider coverage before preparing an analysis."
                      : "Evidence is unavailable."}
                </p>
              }
            />
          </div>
        </section>
        <BehaviorAnalysisDetail
          current={current}
          history={history}
          data={data}
          canAnalyze={canAnalyze}
          canReview={canReview}
          busy={busy}
          mutate={mutate}
        />
      </div>
      <BehaviorWorkspaceTools
        key={environment.id}
        data={data}
        readError={!data ? error : undefined}
        canAnalyze={canAnalyze}
        canBind={canBind}
        busy={busy}
        mutate={mutate}
      />
    </PageContainer>
  );
}

"use client";
import Link from "next/link";
import { BrainCircuit, Database, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

import { BehaviorAnalysisDetail } from "./analysis-detail";
import { BehaviorMonitoredUsers } from "./monitored-users";
import { BehaviorWorkspaceTools } from "./workspace-tools";
import { panel, input, score, Tag, behaviorSourceLabel } from "./workspace-presentation";
import { readBehaviorWorkspace, mutateBehaviorWorkspace } from "@/services/behavior-intelligence.client";
import { analysisDecision, analysisInterval, isWindowExperiment, selectBehaviorAnalysis } from "./presentation";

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
  const [activeUserId, setActiveUserId] = useState(initialUserId);
  const [analysisKind, setAnalysisKind] = useState("");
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
  const scopedAnalyses = analyses.filter(
    (row) => !analysisKind || (analysisKind === "experiment" ? isWindowExperiment(row) : !isWindowExperiment(row)),
  );
  const { visible: visibleAnalyses, current: selectedAnalysis } = selectBehaviorAnalysis(
    scopedAnalyses,
    selected,
    query,
    {
      userId: activeUserId,
      endpointId: initialEndpointId,
    },
  );
  const requestedAnalysisMissing = Boolean(
    initialAnalysisId &&
      selected === initialAnalysisId &&
      data?.status === "available" &&
      !analyses.some((row) => row.id === initialAnalysisId),
  );
  const current = requestedAnalysisMissing ? undefined : selectedAnalysis;
  const history = current ? analyses.filter((r) => r.user_id === current.user_id) : [];
  const columns: DataTableColumn<BehaviorAnalysisView>[] = [
    {
      key: "subject",
      header: "User / observation interval",
      priority: "primary",
      cell: (row) => (
        <div>
          <button
            type="button"
            aria-label={`Inspect ${row.user_id}: ${analysisInterval(row)}`}
            aria-pressed={row.id === current?.id}
            className="max-w-64 truncate text-left font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => setSelected(row.id)}
          >
            {row.user_id}
          </button>
          <p className="mt-1 text-xs text-muted-foreground">{analysisInterval(row)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{behaviorSourceLabel(row.record.provenance)}</p>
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
      cell: (row) => <span className="text-xs">{analysisDecision(row)}</span>,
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
            : body.operation === "experiment"
              ? "Experiment scheduled. Refreshing its retained interval and execution status."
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
    setActiveUserId(initialUserId);
    setAnalysisKind("");
  }, [environment.id, initialAnalysisId, initialUserId]);
  const scored = analyses.filter((r) => r.state === "completed" && Number.isFinite(r.record.prediction?.rawScore));
  const signals = scored.filter(
    (r) => r.record.provenance === "native_telemetry" && r.record.prediction?.alert === true,
  );
  const monitored = new Set(data?.bindings.map((binding) => binding.user_id));
  const analyzed = new Set(scored.map((row) => row.user_id));
  const observed = data?.actors
    ? new Set(data.actors.map((actor) => JSON.stringify([actor.deviceId, actor.localActor])))
    : undefined;
  return (
    <PageContainer className="behavior-workspace space-y-5 pb-10">
      <header className="domain-header behavior-header">
        <div>
          <p className="analyst-eyebrow">
            <BrainCircuit className="size-4" />
            Behavior Intelligence
          </p>
          <h1 className="text-page-title">Users, observations & behavioral evidence</h1>
          <p className="text-sm text-muted-foreground">
            Trace observed activity from verified identity to source intervals, features and retained model scores.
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
      {activeUserId || initialEndpointId ? (
        <div className="analyst-context-bar">
          <span>
            Investigation scope:{" "}
            {[activeUserId ? `user ${activeUserId}` : "", initialEndpointId ? `endpoint ${initialEndpointId}` : ""]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <Link href="/behavior-intelligence">Clear investigation filter</Link>
        </div>
      ) : null}
      {requestedAnalysisMissing ? (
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
            ? "Database setup is incomplete. Run the documented setup to enable Behavior Intelligence."
            : "The source could not be read."}{" "}
          Missing data is not zero activity.
        </div>
      ) : null}
      <dl className="analyst-metric-strip">
        {[
          ["Monitored identities", monitored.size],
          ["Users with retained scores", analyzed.size],
          ["Native daily review signals", signals.length],
        ].map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{data?.status === "available" ? value : "—"}</dd>
          </div>
        ))}
        <div>
          <dt>Observed endpoint actors</dt>
          <dd>{data?.status === "available" ? (observed?.size ?? "Not supplied") : "—"}</dd>
          <p>Returned events; attribution requires a verified binding</p>
        </div>
      </dl>
      <BehaviorMonitoredUsers
        key={environment.id}
        data={data}
        selectedUserId={activeUserId}
        endpointId={initialEndpointId}
        onSelect={(id) => {
          setActiveUserId(id);
          setSelected("");
          setQuery("");
        }}
      />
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
            <h2 className="font-semibold">Retained analyses{activeUserId ? " · selected user" : ""}</h2>
            <span className="text-xs text-muted-foreground">{visibleAnalyses.length} shown</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Analysis interval type">
            {[
              ["", "All intervals"],
              ["daily", "Daily"],
              ["experiment", "Window experiments"],
            ].map(([value, title]) => (
              <button
                key={value}
                type="button"
                className={
                  "analyst-secondary-button " + (analysisKind === value ? "text-primary" : "text-muted-foreground")
                }
                aria-pressed={analysisKind === value}
                onClick={() => {
                  setAnalysisKind(value);
                  setSelected("");
                }}
              >
                {title}
              </button>
            ))}
          </div>
          <label className="mt-3 block">
            <span className="sr-only">Find analyses</span>
            <input
              type="search"
              className={input}
              placeholder="Find user, interval, endpoint or state…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="mt-3 max-h-[32rem] overflow-auto">
            <DataTable
              density="compact"
              rows={visibleAnalyses}
              columns={columns}
              getRowKey={(row) => row.id}
              getRowLabel={(row) => row.user_id}
              onRowClick={(row) => setSelected(row.id)}
              ariaLabel="Retained daily and experimental behavior analyses"
              showFieldbar={false}
              rowAriaSelected={(row) => row.id === current?.id}
              emptyState={
                <p className="py-6 text-sm text-muted-foreground">
                  {analyses.length
                    ? "No analyses match this search."
                    : data?.status === "available"
                      ? "No analyses retained. Select a verified identity to schedule an experiment or prepare a closed daily analysis below."
                      : "Evidence is unavailable."}
                </p>
              }
            />
          </div>
        </section>
        <BehaviorAnalysisDetail
          key={current?.id ?? "none"}
          current={current}
          history={history}
          data={data}
          canAnalyze={canAnalyze}
          canReview={canReview}
          busy={busy}
          mutate={mutate}
          onSelectAnalysis={(id) => {
            setSelected(id);
            setQuery("");
          }}
        />
      </div>
      <BehaviorWorkspaceTools
        key={environment.id + ":" + activeUserId}
        selectedUserId={activeUserId}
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

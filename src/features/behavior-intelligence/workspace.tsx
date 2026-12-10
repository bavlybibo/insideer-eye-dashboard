"use client";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  Database,
  FileSearch,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

import { selectBehaviorAnalysis } from "./presentation";

const panel = "rounded-xl border border-border bg-card p-5 sm:p-6";
const input =
  "min-h-10 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary";
const action =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45";
const score = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value.toFixed(6) : "Not scored";
const label = (value: string) => value.replaceAll("_", " ");
function Tag({ value }: { value: string }) {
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
function HistoryChart({ rows }: { rows: BehaviorAnalysisView[] }) {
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
  const points = data.map((r, i) => [
    36 + (i * 628) / Math.max(1, data.length - 1),
    130 - (r.record.prediction?.rawScore ?? 0) * 100,
  ]);
  return (
    <figure className="mt-4">
      <svg
        viewBox="0 0 700 170"
        role="img"
        aria-label="Actual historical raw model scores, from zero to one. The dashed line is the fixed alert threshold."
        className="w-full text-primary"
      >
        <line x1="36" y1="130" x2="664" y2="130" stroke="currentColor" opacity=".2" />
        <line
          x1="36"
          y1={130 - 0.9703136060237885 * 100}
          x2="664"
          y2={130 - 0.9703136060237885 * 100}
          stroke="currentColor"
          strokeDasharray="4 4"
          opacity=".5"
        />
        <polyline points={points.map((p) => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" />
        {points.map((p, i) => (
          <circle key={data[i].id} cx={p[0]} cy={p[1]} r="3" fill="currentColor">
            <title>{data[i].analysis_date + ": " + score(data[i].record.prediction?.rawScore)}</title>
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
        lines connect retained observations only.
      </figcaption>
    </figure>
  );
}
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
  const [userId, setUserId] = useState("");
  const [date, setDate] = useState(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [disposition, setDisposition] = useState("needs_context");
  const [deviceId, setDeviceId] = useState("");
  const [localActor, setLocalActor] = useState("");
  const data = resource?.env === environment.id ? resource.data : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setNotice("");
    fetch("/api/behavior-intelligence", {
      credentials: "same-origin",
      headers: { "x-environment-id": environment.id },
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || body.error) throw new Error(body.error?.message ?? "Behavior workspace is unavailable.");
        if (body.meta?.scope?.environmentId !== environment.id)
          throw new Error("The response environment did not match the selected scope.");
        if (!controller.signal.aborted) setResource({ env: environment.id, data: body.data });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load behavior evidence.");
      });
    return () => controller.abort();
  }, [environment.id, revision]);
  const analyses = data?.analyses ?? [];
  const { visible: visibleAnalyses, current } = selectBehaviorAnalysis(analyses, selected, query, { userId: initialUserId, endpointId: initialEndpointId });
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
          <p className="mt-1 text-xs text-muted-foreground">{row.analysis_date}</p>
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
      const response = await fetch("/api/behavior-intelligence", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-environment-id": scope },
        body: JSON.stringify(body),
      });
      const value = await response.json();
      if (!response.ok || value.error) throw new Error(value.error?.message ?? "Operation failed.");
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
  useEffect(() => {
    setNote("");
    setDisposition("needs_context");
  }, [current?.id]);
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
        <div className="analyst-context-bar"><span>Investigation scope: {initialUserId ? `user ${initialUserId}` : `endpoint ${initialEndpointId}`}</span><Link href="/behavior-intelligence">Clear investigation filter</Link></div>
      ) : null}
      {initialAnalysisId && data?.status === "available" && !analyses.some((row) => row.id === initialAnalysisId) ? <p role="status" className="analyst-warning">The requested analysis is outside the authorized retained view. No evidence from another scope is substituted.</p> : null}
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
            ? "The behavior migration is required."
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
      {analyses.some((row) => row.record.provenance === "controlled_test_input") ? (
        <div role="note" className="behavior-controlled-note">
          <TriangleAlert className="size-4 shrink-0" />
          <p>
            <strong>Controlled test inputs.</strong> Actual model outputs on synthetic user-days. These are not native
            telemetry or validated detections.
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
        <section className={panel + " behavior-evidence"} aria-label="Selected analysis">
          {current ? (
            <>
              <div className="behavior-selection-heading">
                <div>
                  <p className="analyst-eyebrow">Selected user-day</p>
                  <h2 className="mt-1 break-words text-xl font-semibold">{current.user_id}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {current.analysis_date} ·{" "}
                    {current.record.provenance === "controlled_test_input" ? "Controlled input" : current.record.provenance === "native_telemetry" ? "Native telemetry" : "Source unclassified"} ·{" "}
                    {current.record.features?.historyRows ?? "Unknown"} prior observations
                  </p>
                </div>
                <Tag value={current.state} />
              </div>
              <div className="behavior-score-summary">
                <div>
                  <span>Raw model score</span>
                  <strong>{score(current.record.prediction?.rawScore)}</strong>
                </div>
                <div>
                  <span>Fixed threshold</span>
                  <b>0.9703136060237885</b>
                </div>
                <p>
                  {current.record.prediction ? (
                    <>
                      {current.record.prediction.alert ? (
                        <ShieldAlert className="size-4" />
                      ) : (
                        <CheckCircle2 className="size-4" />
                      )}
                      {current.record.prediction.alert
                        ? "Review signal · investigate the evidence"
                        : "Below threshold · no alert"}
                    </>
                  ) : (
                    "No model decision"
                  )}
                </p>
              </div>
              <HistoryChart rows={history} />
              <div className="behavior-counts" role="group" aria-label="Current counts and historical baseline">
                {["logon_events", "file_events", "device_events"].map((key, i) => (
                  <div key={key}>
                    <h3>{label(key)}</h3>
                    <strong>{current.record.observedCounts?.[key] ?? "Unavailable"}</strong>
                    <Tag value={current.record.coverage?.[key] ?? "missing"} />
                    <p>
                      Mean {score(current.record.features?.vector?.[i * 5 + 1])}
                      <br />
                      SD {score(current.record.features?.vector?.[i * 5 + 2])}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Raw scores are not calibrated probabilities. A review signal requires human investigation; it does not
                trigger an endpoint or employment action.
              </p>
              {current.record.failure ? (
                <p role="status" className="analyst-warning">
                  Inference failed: {current.record.failure.reason}. No score was substituted.
                </p>
              ) : null}
              <details className="analyst-disclosure mt-4">
                <summary>
                  <FileSearch className="size-4" />
                  Source evidence & model identity
                </summary>
                <div>
                  <p className="text-xs">
                    {label(current.record.features?.historyStatus ?? "history_unavailable")} ·{" "}
                    {current.record.endpointIds?.length ?? 0} related endpoints
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {current.record.endpointIds?.map((id) => (
                      <Link className="text-xs underline" key={id} href={"/devices/" + encodeURIComponent(id)}>
                        {id}
                      </Link>
                    ))}
                  </div>
                  <ul className="mt-3 max-h-48 overflow-y-auto text-xs">
                    {current.record.evidenceIds?.map((id) => (
                      <li className="break-all" key={id}>
                        {id}
                      </li>
                    ))}
                  </ul>
                  {current.record.evidenceTruncated ? (
                    <p className="text-xs">
                      First 200 of {current.record.evidenceCount} references; the immutable analysis retains the full
                      set.
                    </p>
                  ) : null}
                  <dl className="behavior-technical-grid mt-4">
                    <div>
                      <dt>Model SHA-256</dt>
                      <dd>{current.record.prediction?.modelSha256 ?? data?.model.modelSha256 ?? "Unavailable"}</dd>
                    </div>
                    <div>
                      <dt>Vector SHA-256</dt>
                      <dd>{current.record.prediction?.vectorSha256 ?? "Unavailable"}</dd>
                    </div>
                    <div>
                      <dt>Exact raw score</dt>
                      <dd>{current.record.prediction?.rawScore ?? "Not scored"}</dd>
                    </div>
                    <div>
                      <dt>Engine</dt>
                      <dd>XGBoost 2.1.4 · CPU · 17 Float32 features</dd>
                    </div>
                  </dl>
                </div>
              </details>
              {current.state === "pending" ? (
                <button
                  type="button"
                  className={action + " mt-4"}
                  disabled={busy || !canAnalyze || !data?.model.enabled}
                  onClick={() => mutate({ operation: "run", analysisId: current.id })}
                >
                  Run authorized inference <ArrowRight className="size-4" />
                </button>
              ) : null}
              {canReview ? (
                <details className="analyst-disclosure mt-3">
                  <summary>
                    Analyst review{" "}
                    <span className="text-xs font-normal text-muted-foreground">Append a decision and evidence</span>
                  </summary>
                  <div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        mutate({ operation: "review", analysisId: current.id, disposition, note });
                      }}
                    >
                      <label className="block text-sm">
                        Disposition
                        <select
                          className={input + " mt-1"}
                          value={disposition}
                          onChange={(e) => setDisposition(e.target.value)}
                        >
                          <option value="needs_context">Needs context</option>
                          <option value="benign_anomaly">Benign anomaly</option>
                          <option value="insufficient_evidence">Insufficient evidence</option>
                          <option value="escalate_for_review">Escalate for human review</option>
                        </select>
                      </label>
                      <label className="mt-3 block text-sm">
                        Evidence-based note
                        <textarea
                          className={input + " mt-1 min-h-24"}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          required
                          maxLength={2000}
                        />
                      </label>
                      <button className={action + " mt-3"} disabled={busy || !note.trim()}>
                        Retain review
                      </button>
                      <p className="mt-2 text-xs text-muted-foreground">Append-only. No automated response.</p>
                    </form>
                  </div>
                </details>
              ) : null}
              {data?.reviews
                .filter((r) => r.analysis_id === current.id)
                .map((r) => (
                  <article className="mt-4 border-l-2 border-border pl-3 text-sm" key={r.id}>
                    <Tag value={r.disposition} />
                    <p className="mt-2 whitespace-pre-wrap">{r.note}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.reviewer_id} / {r.created_at}
                    </p>
                  </article>
                ))}
            </>
          ) : (
            <div className="behavior-empty-selection">
              <FileSearch className="size-6" />
              <h2 className="font-semibold">Select a user-day</h2>
              <p>Evidence, score, baseline, and review history appear here.</p>
            </div>
          )}
        </section>
      </div>
      <div className="behavior-tools-grid">
        <details className="analyst-disclosure">
          <summary>
            <Clock3 className="size-4" />
            Prepare a user-day
          </summary>
          <div>
            <p className="mb-3 text-xs text-muted-foreground">
              Requires complete attributable telemetry for the closed UTC day.
            </p>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                mutate({ operation: "prepare", userId, date });
              }}
            >
              <label className="block text-sm">
                Directory user ID
                <input
                  className={input + " mt-1"}
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  required
                  maxLength={200}
                />
              </label>
              <label className="block text-sm">
                Closed UTC date
                <input
                  type="date"
                  className={input + " mt-1"}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </label>
              <button
                className={action}
                disabled={busy || !canAnalyze || !data?.model.analysisEnabled || data.status !== "available"}
              >
                Prepare analysis
              </button>
            </form>
          </div>
        </details>
        {canBind ? (
          <details className="analyst-disclosure">
            <summary>
              <FileSearch className="size-4" />
              Verify actor identity
            </summary>
            <div>
              <p className="mb-3 text-xs text-muted-foreground">
                Bind an observed endpoint identity to an active directory user. Device ownership is not actor evidence.
              </p>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  mutate({ operation: "bind", deviceId, localActor, userId });
                }}
              >
                <label className="block text-sm">
                  Endpoint device ID
                  <input
                    className={input + " mt-1"}
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    required
                    maxLength={200}
                  />
                </label>
                <label className="block text-sm">
                  Observed local actor
                  <input
                    className={input + " mt-1"}
                    value={localActor}
                    onChange={(e) => setLocalActor(e.target.value)}
                    required
                    maxLength={256}
                  />
                </label>
                <label className="block text-sm">
                  Directory user ID
                  <input
                    className={input + " mt-1"}
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    required
                    maxLength={200}
                  />
                </label>
                <button className={action} disabled={busy || !userId.trim() || data?.status !== "available"}>
                  Retain verified binding
                </button>
              </form>
            </div>
          </details>
        ) : null}
        <details className="analyst-disclosure">
          <summary>
            <TriangleAlert className="size-4" />
            Model & evaluation limits
          </summary>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>
              End-of-day decisions; previous 30 observed rows, minimum five for an established baseline, sample standard
              deviation. Missing coverage never becomes genuine zero activity.
            </p>
            <p>
              Development validation only: ROC-AUC 0.9961 is not accuracy. Precision 43.65%, recall 39.11%; final
              held-out evaluation and live endpoint generalization are unverified.
            </p>
            <p>
              The training day union included email and HTTP. Endpoint-only production coverage differs. No retraining
              or threshold adjustment was performed.
            </p>
            <p>
              {data?.model.configured
                ? "Worker paths are configured. Retained predictions establish only their actual recorded executions."
                : "Inference worker is not configured."}
            </p>
          </div>
        </details>
      </div>
      <section className="behavior-endpoints">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Activity className="size-4" />
            Related endpoint context
          </h2>
          <Link className="text-sm text-primary underline-offset-4 hover:underline" href="/devices">
            Open fleet →
          </Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data?.endpoints.map((endpoint) => (
            <Link
              key={endpoint.id}
              href={"/agents/" + encodeURIComponent(endpoint.id)}
              className="rounded-lg border border-border p-3 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="flex justify-between gap-3">
                <span className="text-sm font-medium capitalize">{endpoint.platform}</span>
                <Tag value={endpoint.status} />
              </div>
              <p className="mt-1 truncate text-xs">{endpoint.deviceId}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {label(endpoint.telemetryState)} · {endpoint.lastHeartbeatAt ?? "No heartbeat"}
              </p>
            </Link>
          ))}
        </div>
        {data?.status === "available" && !data.endpoints.length ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No endpoint enrolled in this environment. Controlled model inputs do not establish native connectivity.
          </p>
        ) : null}
      </section>
    </PageContainer>
  );
}

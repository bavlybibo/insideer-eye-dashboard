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
  Layers3,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";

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
      <p className="py-10 text-center text-sm text-muted-foreground">
        At least two verified end-of-day scores are needed for a history chart.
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
}: {
  canAnalyze: boolean;
  canReview: boolean;
  canBind: boolean;
}) {
  const { environment } = useControlPlaneContext();
  const envRef = useRef(environment.id);
  envRef.current = environment.id;
  const [resource, setResource] = useState<{ env: string; data: BehaviorWorkspaceView } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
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
    setSelected("");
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
  const current = analyses.find((r) => r.id === selected) ?? analyses[0];
  const history = current ? analyses.filter((r) => r.user_id === current.user_id) : [];
  const columns: DataTableColumn<BehaviorAnalysisView>[] = [
    {
      key: "subject",
      header: "User / day",
      priority: "primary",
      cell: (row) => (
        <div>
          <button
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
  const scored = analyses.filter((r) => r.state === "completed");
  const signals = scored.filter((r) => r.record.prediction?.alert === true);
  return (
    <PageContainer className="space-y-6 pb-14">
      <header className="border-b border-border pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <BrainCircuit className="size-4" />
          <span>SOC / BEHAVIOR INTELLIGENCE</span>
          <span aria-hidden="true"> / </span>
          <span>{environment.name}</span>
        </div>
        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Behavior, in context.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
              End-of-day user observations, rolling baselines and the frozen XGBoost model. Every score stays linked to
              its coverage, identity and source evidence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tag
              value={
                data
                  ? data.model.enabled
                    ? "inference_enabled"
                    : "inference_not_activated"
                  : "model_state_unavailable"
              }
            />
            <button
              type="button"
              className="min-h-10 rounded-md border border-border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={() => setRevision((r) => r + 1)}
            >
              Refresh evidence
            </button>
          </div>
        </div>
      </header>
      {error ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          {error}
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-border p-4 text-sm">
          {notice}
        </p>
      ) : null}
      {!data && !error ? (
        <p role="status" className="py-12 text-muted-foreground">
          Loading this environment's retained evidence...
        </p>
      ) : null}
      {data?.status === "unavailable" ? (
        <div className={panel}>
          <h2 className="flex items-center gap-2 font-semibold">
            <Database className="size-4" />
            Evidence store unavailable
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.reason === "schema_not_initialized"
              ? "The additive behavior migration has not been applied in this environment. No model score is available."
              : "The scoped evidence store could not be read. Missing data is not represented as healthy or zero activity."}
          </p>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            "Retained analyses",
            data?.status === "available" ? String(analyses.length) : "Unavailable",
            "Latest 100 records in this environment",
          ],
          [
            "Scored user-days",
            data?.status === "available" ? String(scored.length) : "Unavailable",
            "Completed model responses only",
          ],
          [
            "Review signals",
            data?.status === "available" ? String(signals.length) : "Unavailable",
            "Raw score meets the frozen threshold",
          ],
          [
            "Actor bindings",
            data?.status === "available" ? String(data.bindings.length) : "Unavailable",
            "Explicit endpoint-to-directory identity",
          ],
        ].map(([title, value, detail]) => (
          <section key={title} className={panel}>
            <p className="text-xs text-muted-foreground">{title}</p>
            <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</p>
          </section>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <main className="min-w-0 space-y-6">
          {analyses.some((row) => row.record.provenance === "controlled_test_input") ? (
            <div role="note" className="rounded-lg border border-warning/40 bg-warning/5 p-4 text-sm">
              <strong>Controlled test inputs.</strong> These model results exercise the actual inference engine using
              explicitly synthetic user-day facts. They are not native endpoint telemetry or validated detections.
            </div>
          ) : null}
          <section className={panel}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Analysis workbench</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  A review signal is a question for an analyst, not a finding of misconduct.
                </p>
              </div>
              <Layers3 className="size-4 text-muted-foreground" />
            </div>
            <div className="mt-5">
              <DataTable
                rows={analyses}
                columns={columns}
                getRowKey={(row) => row.id}
                getRowLabel={(row) => row.user_id}
                onRowClick={(row) => setSelected(row.id)}
                ariaLabel="End-of-day behavior analyses"
                showFieldbar={false}
                rowAriaSelected={(row) => row.id === current?.id}
                emptyState={
                  <p className="p-8 text-center text-sm text-muted-foreground">
                    {data?.status === "available"
                      ? "No end-of-day analyses have been retained. Bind actual actors and verify provider coverage before preparing a user-day."
                      : "Retained evidence is unavailable for this environment."}
                  </p>
                }
              />
            </div>
          </section>
          {current ? (
            <section className={panel}>
              <p className="text-xs uppercase tracking-widest text-muted-foreground">Selected evidence</p>
              <h2 className="mt-2 break-all text-xl font-semibold">{current.user_id}</h2>
              <p className="mt-2 text-xs text-muted-foreground">
                {current.record.provenance === "controlled_test_input"
                  ? "Controlled test input / "
                  : "Native telemetry / "}
                {current.analysis_date} / {current.record.features?.historyRows ?? "Unavailable"} previous observed rows
                / {label(current.record.features?.historyStatus ?? "history_unavailable")}
              </p>
              <HistoryChart rows={history} />
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {["logon_events", "file_events", "device_events"].map((key, i) => (
                  <div className="rounded-lg border border-border p-4" key={key}>
                    <p className="text-xs text-muted-foreground">{label(key)}</p>
                    <div className="mt-2">
                      <Tag value={current.record.coverage?.[key] ?? "missing"} />
                    </div>
                    <p className="mt-3 text-sm">
                      Observed:{" "}
                      <strong className="tabular-nums">{current.record.observedCounts?.[key] ?? "Unavailable"}</strong>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Prior mean {score(current.record.features?.vector?.[i * 5 + 1])} / SD{" "}
                      {score(current.record.features?.vector?.[i * 5 + 2])}
                    </p>
                  </div>
                ))}
              </div>
              {current.record.failure ? (
                <p className="mt-4 rounded-md border border-warning/30 p-3 text-sm" role="status">
                  Inference failed: {current.record.failure.reason}. No score or success was substituted.
                </p>
              ) : null}
              <details className="mt-5 rounded-lg border border-border p-4">
                <summary className="cursor-pointer text-sm font-medium">Source evidence and related endpoints</summary>
                <div className="mt-3 flex flex-wrap gap-2">
                  {current.record.endpointIds?.map((id) => (
                    <Link
                      className="rounded border border-border px-2 py-1 font-mono text-xs underline"
                      key={id}
                      href={"/devices/" + encodeURIComponent(id)}
                    >
                      {id}
                    </Link>
                  ))}
                </div>
                <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto font-mono text-xs text-muted-foreground">
                  {current.record.evidenceTruncated ? (
                    <p className="text-xs text-muted-foreground">
                      Showing the first 200 of {current.record.evidenceCount} evidence references. The immutable
                      analysis retains the full set.
                    </p>
                  ) : null}
                  {current.record.evidenceIds?.map((id) => (
                    <li className="break-all" key={id}>
                      {id}
                    </li>
                  ))}
                </ul>
              </details>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  className={action}
                  disabled={busy || !canAnalyze || !data?.model.enabled || current.state !== "pending"}
                  onClick={() => mutate({ operation: "run", analysisId: current.id })}
                >
                  Run authorized inference <ArrowRight className="size-4" />
                </button>
              </div>
              {canReview ? (
                <form
                  className="mt-6 border-t border-border pt-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    mutate({ operation: "review", analysisId: current.id, disposition, note });
                  }}
                >
                  <h3 className="text-sm font-semibold">Analyst review</h3>
                  <label className="mt-3 block text-xs text-muted-foreground">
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
                  <label className="mt-3 block text-xs text-muted-foreground">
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
                  <p className="mt-2 text-xs text-muted-foreground">
                    Append-only review. No disciplinary or endpoint response action is triggered.
                  </p>
                </form>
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
            </section>
          ) : null}
          <section className={panel}>
            <h2 className="flex items-center gap-2 font-semibold">
              <Activity className="size-4" />
              Shared endpoint context
            </h2>
            <p className="mt-2 text-xs text-muted-foreground">
              Windows and Linux share the same control plane. Connectivity is separate from model coverage.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {data?.endpoints.map((endpoint) => (
                <Link
                  key={endpoint.id}
                  href={"/agents/" + encodeURIComponent(endpoint.id)}
                  className="rounded-lg border border-border p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex justify-between gap-3">
                    <span className="text-sm font-medium capitalize">{endpoint.platform}</span>
                    <Tag value={endpoint.status} />
                  </div>
                  <p className="mt-2 truncate font-mono text-xs">{endpoint.deviceId}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Telemetry {label(endpoint.telemetryState)} / {endpoint.lastHeartbeatAt ?? "No heartbeat"}
                  </p>
                </Link>
              ))}
            </div>
            {data?.status === "available" && !data.endpoints.length ? (
              <p className="mt-4 text-sm text-muted-foreground">
                No endpoint is enrolled in this authorized environment.
              </p>
            ) : null}
          </section>
        </main>
        <aside className="space-y-6">
          <section className={panel}>
            <h2 className="flex items-center gap-2 font-semibold">
              <BrainCircuit className="size-4" />
              Frozen model contract
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              {[
                ["Engine", "XGBoost 2.1.4  /  CPU"],
                ["Decision unit", "Closed observed user-day"],
                ["Inputs", "17 Float32 features"],
                ["History", "Previous 30 observed rows"],
                ["Threshold", "0.9703136060237885"],
                ["Score", "Raw model output"],
              ].map(([k, v]) => (
                <div className="flex justify-between gap-4" key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 break-all border-t border-border pt-4 font-mono text-xs leading-5 text-muted-foreground">
              {data?.model.modelSha256 ?? "Model identity loading"}
            </p>
            <p className="mt-3 text-xs text-muted-foreground">
              {data?.model.configured
                ? "Worker paths configured; actual health requires a verified run."
                : "Inference worker is not configured."}
            </p>
          </section>
          <section className={panel}>
            <h2 className="flex items-center gap-2 font-semibold">
              <Clock3 className="size-4" />
              Prepare a user-day
            </h2>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                mutate({ operation: "prepare", userId, date });
              }}
            >
              <label className="block text-xs text-muted-foreground">
                Directory user ID
                <input
                  className={input + " mt-1"}
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  required
                  maxLength={200}
                />
              </label>
              <label className="block text-xs text-muted-foreground">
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
                className={action + " w-full"}
                disabled={busy || !canAnalyze || !data?.model.analysisEnabled || data.status !== "available"}
              >
                Prepare analysis
              </button>
            </form>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              Collection, preparation and inference require their authorized environment configuration. A missing
              provider never becomes a genuine zero.
            </p>
          </section>
          {canBind ? (
            <section className={panel}>
              <h2 className="flex items-center gap-2 font-semibold">
                <FileSearch className="size-4" />
                Verify actor identity
              </h2>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Bind an observed OS identity to an active directory user. Device ownership and service accounts are not
                substituted.
              </p>
              <form
                className="mt-4 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  mutate({ operation: "bind", deviceId, localActor, userId });
                }}
              >
                {[
                  ["Endpoint device ID", deviceId, setDeviceId],
                  ["Observed SID / local actor", localActor, setLocalActor],
                ].map(([title, value, setter]) => (
                  <label className="block text-xs text-muted-foreground" key={String(title)}>
                    {String(title)}
                    <input
                      className={input + " mt-1"}
                      value={String(value)}
                      onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                      maxLength={200}
                      required
                    />
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">Directory user: {userId || "Choose above"}</p>
                <button className={action + " w-full"} disabled={busy || !userId || data?.status !== "available"}>
                  Retain verified binding
                </button>
              </form>
            </section>
          ) : null}
          <section className={panel}>
            <h2 className="flex items-center gap-2 font-semibold">
              <TriangleAlert className="size-4" />
              Interpretation limits
            </h2>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              Development validation only. ROC-AUC 0.9961 is not detection accuracy. Validation precision was 43.65% and
              recall 39.11%; the held-out test was not evaluated.
            </p>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              The training day union included email and HTTP. Endpoint-only production coverage differs. Scores are not
              calibrated probabilities, real-time detections, or proof of misconduct.
            </p>
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              Provider gaps, cold history and environment limitations remain visible. Human review is required; this
              workspace performs no automated response.
            </p>
          </section>
        </aside>
      </div>
    </PageContainer>
  );
}

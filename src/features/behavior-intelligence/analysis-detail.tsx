"use client";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileSearch, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { BehaviorAnalysisView, BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { panel, input, action, score, label, Tag, HistoryChart, behaviorSourceLabel } from "./workspace-presentation";
export function BehaviorAnalysisDetail({
  current,
  history,
  data,
  canAnalyze,
  canReview,
  busy,
  mutate,
}: {
  current?: BehaviorAnalysisView;
  history: BehaviorAnalysisView[];
  data?: BehaviorWorkspaceView;
  canAnalyze: boolean;
  canReview: boolean;
  busy: boolean;
  mutate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [disposition, setDisposition] = useState("needs_context");
  useEffect(() => {
    setNote("");
    setDisposition("needs_context");
  }, [current?.id]);
  return (
    <section className={panel + " behavior-evidence"} aria-label="Selected analysis">
      {current ? (
        <>
          <div className="behavior-selection-heading">
            <div>
              <p className="analyst-eyebrow">Selected user-day</p>
              <h2 className="mt-1 break-words text-xl font-semibold">{current.user_id}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {current.analysis_date} UTC · {behaviorSourceLabel(current.record.provenance)} ·{" "}
                {current.record.features?.historyRows ?? "Unknown"} prior observations
              </p>
            </div>
            <Tag value={current.state} />
          </div>
          {current.record.features?.historyCoverageGaps?.length ? (
            <p role="status" className="analyst-warning">
              Cold start: historical statistics are withheld. Incomplete prior observations remain visible in source
              details and were not replaced with activity counts.
            </p>
          ) : null}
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
          {current.state === "blocked" ? (
            <div role="status" className="analyst-warning mt-3">
              <strong>Preparation blocked: {current.record.features?.status ?? current.state}</strong>
              {current.record.features?.missing?.length ? (
                <ul className="mt-2 list-inside list-disc text-sm">
                  {current.record.features.missing.map((reason) => (
                    <li className="break-all" key={reason}>
                      {reason}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-2 text-xs">
                Inspect identity, source coverage and retained history before preparing this user-day again.
              </p>
            </div>
          ) : null}
          <HistoryChart rows={history.filter((row) => row.record.provenance === current.record.provenance)} />
          <p className="mt-1 text-xs text-muted-foreground">
            History includes only the selected source classification: {behaviorSourceLabel(current.record.provenance)}.
          </p>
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
                  First 200 of {current.record.evidenceCount} references; the immutable analysis retains the full set.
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
              disabled={busy || !canAnalyze || data?.status !== "available" || !data.model.enabled}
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
                  <button className={action + " mt-3"} disabled={busy || data?.status !== "available" || !note.trim()}>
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
  );
}

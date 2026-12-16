"use client";

import Link from "next/link";
import { ArrowRight, BrainCircuit } from "lucide-react";
import { useEffect, useState } from "react";
import { useControlPlaneContext } from "@/components/providers/control-plane-context-provider";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { readBehaviorWorkspace } from "@/services/behavior-intelligence.client";
import { analysisHref, summarizeBehaviorReview } from "./presentation";

export function BehaviorOperatingSummary() {
  const { environment } = useControlPlaneContext();
  const [resource, setResource] = useState<{ env: string; data: BehaviorWorkspaceView } | null>(null);
  const [errorEnv, setErrorEnv] = useState("");
  const [revision, setRevision] = useState(0);
  const data = resource?.env === environment.id ? resource.data : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setErrorEnv("");
    readBehaviorWorkspace(environment.id, controller.signal, true)
      .then((data) => {
        if (!controller.signal.aborted) setResource({ env: environment.id, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setErrorEnv(environment.id);
      });
    return () => controller.abort();
  }, [environment.id, revision]);
  const unavailable = errorEnv === environment.id || data?.status === "unavailable";
  const summary = data?.status === "available" ? summarizeBehaviorReview(data) : undefined;
  const priority = summary?.needsReview.slice(0, 3) ?? [];
  const controlledInputs =
    summary?.controlled.filter((row) => String(row.record.provenance) === "controlled_test_input") ?? [];
  const controlledReplay =
    data?.analyses.filter(
      (row) =>
        String(row.record.provenance) === "controlled_replay" &&
        row.state === "completed" &&
        typeof row.record.prediction?.rawScore === "number" &&
        Number.isFinite(row.record.prediction.rawScore),
    ) ?? [];
  const unclassified =
    summary?.unattributed.filter((row) => String(row.record.provenance) !== "controlled_replay") ?? [];
  return (
    <section
      className="behavior-operating-summary"
      aria-labelledby="behavior-operating-title"
      aria-busy={!data && !unavailable}
    >
      <header>
        <div>
          <BrainCircuit aria-hidden="true" />
          <div>
            <p>Behavioral review</p>
            <h2 id="behavior-operating-title">Identity coverage & review</h2>
          </div>
        </div>
        <Link href="/behavior-intelligence">
          Open workspace <ArrowRight aria-hidden="true" />
        </Link>
      </header>
      {unavailable ? (
        <p role="status">
          Behavior evidence is unavailable.{" "}
          <button className="underline" type="button" onClick={() => setRevision((v) => v + 1)}>
            Retry read
          </button>
        </p>
      ) : !summary ? (
        <p role="status">Loading authorized evidence…</p>
      ) : (
        <>
          <dl>
            <div>
              <dt>Verified identities</dt>
              <dd>{new Set(data?.bindings.map((row) => row.user_id)).size}</dd>
            </div>
            <div>
              <dt>Native user-days scored</dt>
              <dd>{summary.native.length || "Not observed"}</dd>
            </div>
            <div>
              <dt>Native signals to review</dt>
              <dd>{summary.native.length ? summary.needsReview.length : "Not assessed"}</dd>
            </div>
            <div>
              <dt>Coverage or inference blocked</dt>
              <dd>{summary.blocked.length ? (
                <Link className="text-primary underline underline-offset-4" href={analysisHref(summary.blocked[0].id)}>
                  {summary.blocked.length} · Inspect latest
                </Link>
              ) : "0"}</dd>
            </div>
          </dl>
          {priority.length ? (
            <ul>
              {priority.map((row) => (
                <li key={row.id}>
                  <Link href={analysisHref(row.id)}>
                    <strong>{row.user_id}</strong>
                    <span>{row.analysis_date} · Review signal</span>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              {summary.native.length
                ? "No unreviewed native signal in the retained view. Below-threshold scores do not establish an all-clear."
                : "Native behavioral analysis begins with verified user attribution and complete daily source coverage."}
            </p>
          )}
          {controlledInputs.length ? (
            <p className="behavior-reference-note">
              {controlledInputs.length} controlled test input result(s) retained separately.{" "}
              <Link href={analysisHref(controlledInputs[0].id)}>Inspect reference evidence</Link>
            </p>
          ) : null}
          {controlledReplay.length ? (
            <p className="behavior-reference-note">
              {controlledReplay.length} controlled replay result(s) retained separately.{" "}
              <Link href={analysisHref(controlledReplay[0].id)}>Inspect controlled replay</Link>
            </p>
          ) : null}
          {unclassified.length ? (
            <p>Some retained scores have no verified source classification; they are excluded from native counts.</p>
          ) : null}
          {summary.experimental.length ? (
            <p className="behavior-reference-note">
              {summary.experimental.length} native window experiment(s) scored; production alerts suppressed.{" "}
              <Link href={analysisHref(summary.experimental[0].id)}>Inspect experiment evidence</Link>
            </p>
          ) : null}
          <small>
            Latest 100 analyses · Daily signals require analyst review.
          </small>
        </>
      )}
    </section>
  );
}

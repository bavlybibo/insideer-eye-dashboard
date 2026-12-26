"use client";
import { Clock3, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { action } from "./workspace-presentation";
import { BehaviorSourceReadiness } from "./source-readiness";
import { BehaviorObservedActors } from "./observed-actors";
import { BehaviorSourceEndpoints } from "./source-endpoints";
import { BehaviorWindowExperiment } from "./window-experiment";

export function BehaviorWorkspaceTools({
  data,
  selectedUserId = "",
  readError,
  canAnalyze,
  canBind,
  busy,
  mutate,
}: {
  data?: BehaviorWorkspaceView;
  selectedUserId?: string;
  readError?: string;
  canAnalyze: boolean;
  canBind: boolean;
  busy: boolean;
  mutate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [userId, setUserId] = useState(selectedUserId);
  const [date, setDate] = useState(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  const dayStart = Date.parse(date + "T00:00:00Z");
  const closedDay =
    Number.isFinite(dayStart) &&
    new Date(dayStart).toISOString().slice(0, 10) === date &&
    date < new Date().toISOString().slice(0, 10);
  const prepareBlocker = !canAnalyze
    ? "Analysis preparation requires detections.manage permission."
    : data?.status !== "available"
      ? "Restore the evidence read before preparation."
      : !data.model.analysisEnabled
        ? "Analysis preparation is disabled by server configuration."
        : !userId.trim()
          ? "Enter the directory user ID in Source readiness."
          : !closedDay
            ? "Choose a valid, closed UTC day in Source readiness."
            : "";
  return (
    <>
      <h2 className="font-semibold">Prepare & verify sources</h2>
      <BehaviorWindowExperiment
        key={selectedUserId}
        data={data}
        userId={selectedUserId}
        canAnalyze={canAnalyze}
        busy={busy}
        mutate={mutate}
      />
      <details className="analyst-disclosure">
        <summary>
          <Clock3 className="size-4" />
          Daily source readiness & preparation inputs
        </summary>
        <div>
          <BehaviorSourceReadiness
            data={data}
            readError={readError}
            userId={userId}
            date={date}
            setUserId={setUserId}
            setDate={setDate}
          />
        </div>
      </details>
      <div className="behavior-tools-grid">
        <details className="analyst-disclosure">
          <summary>
            <Clock3 className="size-4" />
            Prepare the selected user-day
          </summary>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Requires complete attributable telemetry for the closed UTC day. The server checks source coverage and
              records actual blockers. Preparation does not run inference.
            </p>
            <p className="break-all text-sm">
              Directory: {userId.trim() || "Not selected"} · UTC day: {date || "Not selected"}
            </p>
            {prepareBlocker ? (
              <p role="status" className="analyst-warning">
                {prepareBlocker}
              </p>
            ) : null}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (busy || prepareBlocker) return;
                void mutate({ operation: "prepare", userId: userId.trim(), date });
              }}
            >
              <button className={action} disabled={busy || Boolean(prepareBlocker)}>
                Prepare analysis
              </button>
            </form>
          </div>
        </details>
        <BehaviorObservedActors data={data} canBind={canBind} busy={busy} mutate={mutate} />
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
              {!data
                ? "Worker configuration is unavailable."
                : data.model.configured
                  ? "Worker paths are configured. Retained predictions establish only their actual recorded executions."
                  : "Inference worker is not configured."}
            </p>
          </div>
        </details>
      </div>
      <BehaviorSourceEndpoints data={data} />
    </>
  );
}

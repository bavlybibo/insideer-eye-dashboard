"use client";
import Link from "next/link";
import { Activity, Clock3, FileSearch, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { input, action, label, Tag } from "./workspace-presentation";
export function BehaviorWorkspaceTools({
  data,
  canAnalyze,
  canBind,
  busy,
  mutate,
}: {
  data?: BehaviorWorkspaceView;
  canAnalyze: boolean;
  canBind: boolean;
  busy: boolean;
  mutate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [userId, setUserId] = useState("");
  const [date, setDate] = useState(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
  const [deviceId, setDeviceId] = useState("");
  const [localActor, setLocalActor] = useState("");
  return (
    <>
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
                <span className="text-sm font-semibold">{endpoint.hostname ?? endpoint.platform}</span>
                <Tag value={endpoint.status} />
              </div>
              <p className="mt-1 text-sm capitalize">
                {endpoint.platform} · {data.bindings.filter((b) => b.device_id === endpoint.deviceId).length} verified
                actor bindings
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Delivery: {label(endpoint.telemetryState)} ·{" "}
                {endpoint.lastHeartbeatAt ? "Heartbeat received" : "No heartbeat"}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {endpoint.collection?.filter((s) => s.coverage === "partial").length ?? 0} partial providers. Delivery
                does not establish a complete user-day.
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
    </>
  );
}

"use client";

import { useState } from "react";
import { FlaskConical } from "lucide-react";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { action, input } from "./workspace-presentation";

function asUtc(value: string) {
  return Date.parse(value ? `${value}Z` : "");
}

export function BehaviorWindowExperiment({
  data,
  userId,
  canAnalyze,
  busy,
  mutate,
}: {
  data?: BehaviorWorkspaceView;
  userId: string;
  canAnalyze: boolean;
  busy: boolean;
  mutate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [deviceId, setDeviceId] = useState("");
  const [presetMinutes, setPresetMinutes] = useState(5);
  const [startUtc, setStartUtc] = useState("");
  const [endUtc, setEndUtc] = useState("");
  const devices = [
    ...new Set(
      data?.bindings.filter((binding) => binding.user_id === userId).map((binding) => binding.device_id) ?? [],
    ),
  ];
  const selectedDevice = devices.includes(deviceId) ? deviceId : devices.length === 1 ? devices[0] : "";
  function requestedWindow() {
    const start = presetMinutes ? Date.now() : asUtc(startUtc);
    return { start, end: presetMinutes ? start + presetMinutes * 60_000 : asUtc(endUtc) };
  }
  function blocker() {
    if (!canAnalyze) return "Requires detections.manage permission.";
    if (data?.status !== "available") return "Restore the evidence read before scheduling.";
    if (!data.model.analysisEnabled) return "Analysis preparation is disabled by server configuration.";
    if (!userId) return "Select a directory user in Monitored & analyzed users.";
    if (!devices.length) return "No verified endpoint actor binding returned for this user.";
    if (!selectedDevice) return "Choose a verified endpoint.";
    const { start, end } = requestedWindow();
    if (!Number.isFinite(start) || !Number.isFinite(end))
      return "Choose the start and end of the UTC observation window.";
    if (end - start < 5 * 60_000 || end - start > 10 * 60_000)
      return "Choose one actual observation interval lasting 5–10 minutes.";
    if (new Date(start).toISOString().slice(0, 10) !== new Date(end).toISOString().slice(0, 10))
      return "Start and end must fall on the same UTC day.";
    if (end > Date.now() + 4 * 3_600_000) return "Choose a window closer to the current time.";
    return "";
  }
  const reason = blocker();
  return (
    <details className="analyst-disclosure">
      <summary>
        <FlaskConical className="size-4" />
        Schedule a 5–10 minute native experiment
      </summary>
      <form
        className="space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || blocker()) return;
          const { start, end } = requestedWindow();
          void mutate({
            operation: "experiment",
            userId,
            deviceId: selectedDevice,
            startUtc: new Date(start).toISOString(),
            endUtc: new Date(end).toISOString(),
          });
        }}
      >
        <p className="text-xs text-muted-foreground">
          A short observation window is experimental, not daily risk. Its threshold comparison never creates a
          production alert.
        </p>
        <p className="break-all text-sm">Directory user: {userId || "Not selected"}</p>
        <label className="block text-sm">
          Verified endpoint
          <select
            className={input + " mt-1"}
            value={selectedDevice}
            onChange={(event) => setDeviceId(event.target.value)}
            required
          >
            <option value="">Select endpoint…</option>
            {devices.map((id) => (
              <option key={id} value={id}>
                {data?.endpoints.find((endpoint) => endpoint.deviceId === id)?.hostname ?? id} · {id}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Native observation window duration">
          {[
            [5, "Next 5 minutes"],
            [10, "Next 10 minutes"],
            [0, "Recorded UTC interval"],
          ].map(([minutes, title]) => (
            <button
              type="button"
              key={minutes}
              aria-pressed={presetMinutes === minutes}
              className={
                "analyst-secondary-button " + (presetMinutes === minutes ? "text-primary" : "text-muted-foreground")
              }
              onClick={() => setPresetMinutes(Number(minutes))}
            >
              {title}
            </button>
          ))}
        </div>
        {presetMinutes ? (
          <p className="text-sm">One {presetMinutes}-minute window, starting when you schedule it.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Start (UTC)
              <input
                type="datetime-local"
                step="1"
                className={input + " mt-1"}
                value={startUtc}
                onChange={(event) => setStartUtc(event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              End (UTC, exclusive)
              <input
                type="datetime-local"
                step="1"
                className={input + " mt-1"}
                value={endUtc}
                onChange={(event) => setEndUtc(event.target.value)}
                required
              />
            </label>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Use one 5–10 minute interval of actual native activity. The server verifies attribution, complete interval
          receipts and history eligibility. Future windows are due 90 seconds after their end; retained past windows are
          due immediately.
        </p>
        {reason ? (
          <p role="status" className="text-xs text-muted-foreground">
            {reason}
          </p>
        ) : null}
        <button className={action} disabled={busy || Boolean(reason)}>
          {busy
            ? "Recording…"
            : presetMinutes
              ? `Schedule ${presetMinutes}-minute experiment`
              : "Schedule recorded-window experiment"}
        </button>
      </form>
    </details>
  );
}

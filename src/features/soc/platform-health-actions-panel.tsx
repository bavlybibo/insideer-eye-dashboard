"use client";

import { useMemo, useState } from "react";
import { Download, PlayCircle, RadioTower } from "lucide-react";

import { Button } from "@/components/ui/button";
import { API_CONTRACTS } from "@/config/api-contracts";
import { apiRequest } from "@/services/http-client";
import type { HuntingSchedule, SavedHunt, UpdateRingAssignment, UpdateRingName } from "@/types/soc";

export function PlatformHealthActionsPanel({
  savedHunts,
  schedules,
  updateRings,
  canManageHunts,
  canExport,
  canRollout,
}: {
  savedHunts: SavedHunt[];
  schedules: HuntingSchedule[];
  updateRings: { assignments: UpdateRingAssignment[] };
  canManageHunts: boolean;
  canExport: boolean;
  canRollout: boolean;
}) {
  const [savedQueryId, setSavedQueryId] = useState(savedHunts[0]?.id ?? "");
  const [cadenceMinutes, setCadenceMinutes] = useState(60);
  const [agentId, setAgentId] = useState(updateRings.assignments[0]?.agentId ?? "");
  const [ring, setRing] = useState<UpdateRingName>("stable");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const enabledSchedules = useMemo(
    () => schedules.filter((item) => item.state === "enabled").length,
    [schedules],
  );

  async function createSchedule() {
    if (!canManageHunts || !savedQueryId) return;
    setBusy(true);
    setNotice("Creating scheduled hunt…");
    try {
      await apiRequest(
        API_CONTRACTS.soc.schedules,
        {
          method: "POST",
          body: JSON.stringify({ savedQueryId, cadenceMinutes, enabled: true }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      setNotice("Scheduled hunt created. Configure the scheduler token/cron runner to execute due hunts automatically.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Scheduled hunt creation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function assignRing() {
    if (!canRollout || !agentId) return;
    setBusy(true);
    setNotice("Recording desired update ring…");
    try {
      await apiRequest(
        API_CONTRACTS.soc.updateRings,
        {
          method: "POST",
          body: JSON.stringify({ agentIds: [agentId], desiredRing: ring }),
        },
        { idempotencyKey: crypto.randomUUID() },
      );
      setNotice("Desired ring recorded. The GA view will show drift until deployment configuration reports the same observed ring.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Update ring assignment failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card/60 p-5" aria-labelledby="platform-health-actions-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">GA controls</p>
          <h2 className="mt-1 text-sm font-semibold" id="platform-health-actions-title">Schedules, exports and update-ring intent</h2>
        </div>
        <span className="text-xs text-muted-foreground">{enabledSchedules} scheduled hunt(s) enabled</span>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <label className="text-xs font-medium" htmlFor="ga-saved-hunt">Saved hunt</label>
          <select
            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
            disabled={!canManageHunts || !savedHunts.length}
            id="ga-saved-hunt"
            onChange={(event) => setSavedQueryId(event.target.value)}
            value={savedQueryId}
          >
            {savedHunts.map((hunt) => <option key={hunt.id} value={hunt.id}>{hunt.name}</option>)}
          </select>
          <div className="mt-2 flex gap-2">
            <select
              aria-label="Scheduled hunt cadence"
              className="min-w-32 rounded-lg border border-border bg-background px-3 py-2 text-xs"
              disabled={!canManageHunts}
              onChange={(event) => setCadenceMinutes(Number(event.target.value))}
              value={cadenceMinutes}
            >
              <option value={60}>Every hour</option>
              <option value={360}>Every 6 hours</option>
              <option value={720}>Every 12 hours</option>
              <option value={1440}>Daily</option>
              <option value={10080}>Weekly</option>
            </select>
            <Button disabled={!canManageHunts || !savedQueryId || busy} onClick={createSchedule} size="sm" variant="secondary">
              <PlayCircle /> Schedule
            </Button>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium" htmlFor="ga-ring-agent">Update-ring desired state</label>
          <select
            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-xs"
            disabled={!canRollout || !updateRings.assignments.length}
            id="ga-ring-agent"
            onChange={(event) => setAgentId(event.target.value)}
            value={agentId}
          >
            {updateRings.assignments.map((item) => (
              <option key={item.agentId} value={item.agentId}>{item.hostname} · observed {item.observedRing ?? "unknown"}</option>
            ))}
          </select>
          <div className="mt-2 flex gap-2">
            <select
              aria-label="Desired update ring"
              className="min-w-32 rounded-lg border border-border bg-background px-3 py-2 text-xs"
              disabled={!canRollout}
              onChange={(event) => setRing(event.target.value as UpdateRingName)}
              value={ring}
            >
              {["canary", "pilot", "broad", "stable", "manual", "hold"].map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
            <Button disabled={!canRollout || !agentId || busy} onClick={assignRing} size="sm" variant="secondary">
              <RadioTower /> Record desired ring
            </Button>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium">Governed exports</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {["fleet", "detections", "audit", "hunts", "slo"].map((resource) => (
              canExport ? (
                <Button asChild key={resource} size="sm" variant="outline">
                  <a href={`/api/soc/exports?resource=${resource}&format=csv`}>
                    <Download /> {resource}
                  </a>
                </Button>
              ) : (
                <Button disabled key={resource} size="sm" variant="outline">
                  <Download /> {resource}
                </Button>
              )
            ))}
          </div>
        </div>
      </div>

      <p aria-live="polite" className="mt-4 min-h-5 text-xs leading-5 text-muted-foreground" role="status">
        {notice}
      </p>
    </section>
  );
}

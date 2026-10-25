import { Activity, CheckCircle2, Wrench } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { exposurePriorityTone, formatExposurePercent } from "@/features/soc/exposure-display";
import { ExposurePriorityField } from "@/features/soc/exposure-priority-field";
import type {
  ExposureBacklogItem,
  ExposureControlState,
  ExposureRemediationWorkspace,
} from "@/types/exposure-remediation";

export function ExposureSelectionPanel({
  selected,
  workspace,
  canManage,
  canApprove,
  busy,
  message,
  ownerId,
  dueAt,
  windowStart,
  windowEnd,
  controlState,
  control,
  exceptionUntil,
  patchId,
  reason,
  setOwnerId,
  setDueAt,
  setWindowStart,
  setWindowEnd,
  setControlState,
  setControl,
  setExceptionUntil,
  setPatchId,
  setReason,
  openObjective,
  objectiveAction,
}: {
  selected: ExposureBacklogItem;
  workspace: ExposureRemediationWorkspace;
  canManage: boolean;
  canApprove: boolean;
  busy: boolean;
  message: string;
  ownerId: string;
  dueAt: string;
  windowStart: string;
  windowEnd: string;
  controlState: ExposureControlState;
  control: string;
  exceptionUntil: string;
  patchId: string;
  reason: string;
  setOwnerId: (value: string) => void;
  setDueAt: (value: string) => void;
  setWindowStart: (value: string) => void;
  setWindowEnd: (value: string) => void;
  setControlState: (value: ExposureControlState) => void;
  setControl: (value: string) => void;
  setExceptionUntil: (value: string) => void;
  setPatchId: (value: string) => void;
  setReason: (value: string) => void;
  openObjective: () => Promise<void>;
  objectiveAction: (action: string, extra?: Record<string, unknown>) => Promise<void>;
}) {
  return (
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <div className="rounded-xl border border-border/65 bg-card/35 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="soc-compact-eyebrow">Selected exposure</p>
            <h3 className="text-lg font-semibold">
              {selected.cveId} · priority {selected.priority.score}
            </h3>
          </div>
          <StatusLabel tone={exposurePriorityTone(selected.priority.score)}>
            {selected.knownExploited ? "Confirmed exploitation history" : "Contextual priority"}
          </StatusLabel>
        </div>
        <ExposurePriorityField item={selected} />
        <div className="mt-4 space-y-2 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">EPSS:</strong> {formatExposurePercent(selected.epssProbability)}
            probability · {formatExposurePercent(selected.epssPercentile)} percentile. Probability is kept as a forecast
            signal, not promoted to a complete risk score.
          </p>
          <p>
            <strong className="text-foreground">Applicability:</strong> {selected.affectedEndpointCount} current
            endpoint(s). Applicability is a hard gate, not a weighting factor.
          </p>
          <p>
            <strong className="text-foreground">Actionability:</strong> {selected.actionability.replaceAll("_", " ")}.
            Patch availability does not reduce exposure priority when no patch exists.
          </p>
          {selected.priority.uncertainty.map((item) => (
            <p key={item}>• {item}</p>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border/65 bg-card/35 p-4">
        <div className="flex items-center gap-2">
          <Wrench className="size-4" />
          <h3 className="font-semibold">Remediation governance</h3>
        </div>
        {!selected.objective ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted-foreground">
              Open a governed objective. The server recommends a due date from current priority evidence and snapshots
              the affected endpoint set for later verification.
            </p>
            <label className="block text-sm">
              Owner
              <select
                className="mt-1 w-full rounded-md border bg-background p-2"
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
              >
                {workspace.owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.name} · {owner.email}
                  </option>
                ))}
              </select>
            </label>
            <button className="button-primary w-full" disabled={!canManage || busy} onClick={openObjective}>
              Open remediation objective
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <span>
                <b>State</b>
                <small className="block text-muted-foreground">
                  {selected.objective.state}
                  {selected.objective.exceptionExpired ? " · exception expired" : ""}
                </small>
              </span>
              <span>
                <b>Version</b>
                <small className="block text-muted-foreground">{selected.objective.version}</small>
              </span>
            </div>
            <label className="block text-sm">
              Owner
              <select
                className="mt-1 w-full rounded-md border bg-background p-2"
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
              >
                {workspace.owners.map((owner) => (
                  <option key={owner.id} value={owner.id}>
                    {owner.name} · {owner.email}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Due date
              <input
                className="mt-1 w-full rounded-md border bg-background p-2"
                type="datetime-local"
                value={dueAt}
                onChange={(event) => setDueAt(event.target.value)}
              />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm">
                Window start
                <input
                  className="mt-1 w-full rounded-md border bg-background p-2"
                  type="datetime-local"
                  value={windowStart}
                  onChange={(event) => setWindowStart(event.target.value)}
                />
              </label>
              <label className="text-sm">
                Window end
                <input
                  className="mt-1 w-full rounded-md border bg-background p-2"
                  type="datetime-local"
                  value={windowEnd}
                  onChange={(event) => setWindowEnd(event.target.value)}
                />
              </label>
            </div>
            <label className="block text-sm">
              Existing controls
              <select
                className="mt-1 w-full rounded-md border bg-background p-2"
                value={controlState}
                onChange={(event) => setControlState(event.target.value as ExposureControlState)}
              >
                <option value="unknown">Unknown</option>
                <option value="none">None</option>
                <option value="partial">Partial</option>
                <option value="strong">Strong</option>
              </select>
            </label>
            <textarea
              className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
              placeholder="Compensating control"
              value={control}
              onChange={(event) => setControl(event.target.value)}
            />
            <button
              className="button-secondary w-full"
              disabled={!canManage || busy || !dueAt}
              onClick={() =>
                objectiveAction("update_governance", {
                  ownerId,
                  dueAt: new Date(dueAt).toISOString(),
                  maintenanceWindow:
                    windowStart && windowEnd
                      ? { startAt: new Date(windowStart).toISOString(), endAt: new Date(windowEnd).toISOString() }
                      : undefined,
                  controlState,
                  compensatingControl: control || undefined,
                })
              }
            >
              Save governance
            </button>
            {selected.patchCandidates.length ? (
              <div className="flex gap-2">
                <select
                  className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm"
                  value={patchId}
                  onChange={(event) => setPatchId(event.target.value)}
                >
                  {selected.patchCandidates.map((patch) => (
                    <option key={patch.id} value={patch.id}>
                      {patch.productName} → {patch.targetVersion}
                    </option>
                  ))}
                </select>
                <button
                  className="button-primary"
                  disabled={
                    !canManage ||
                    busy ||
                    !patchId ||
                    Boolean(
                      selected.campaign &&
                        !["cancelled", "failed", "rolled_back", "completed"].includes(selected.campaign.state),
                    )
                  }
                  onClick={() => objectiveAction("create_campaign", { patchId })}
                >
                  Create campaign
                </button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                className="button-secondary"
                disabled={!canManage || busy}
                onClick={() => objectiveAction("verify")}
              >
                Verify closed
              </button>
              <button
                className="button-secondary"
                disabled={
                  !canManage || busy || !["verified", "deferred", "risk_accepted"].includes(selected.objective!.state)
                }
                onClick={() => objectiveAction("reopen")}
              >
                Reopen
              </button>
            </div>
            {canApprove ? (
              <>
                <label className="block text-sm">
                  Exception expires
                  <input
                    className="mt-1 w-full rounded-md border bg-background p-2"
                    type="datetime-local"
                    value={exceptionUntil}
                    onChange={(event) => setExceptionUntil(event.target.value)}
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    className="button-secondary flex-1"
                    disabled={busy || !exceptionUntil}
                    onClick={() =>
                      objectiveAction("defer", {
                        until: new Date(exceptionUntil).toISOString(),
                        compensatingControl: control || undefined,
                      })
                    }
                  >
                    Defer
                  </button>
                  <button
                    className="button-secondary flex-1"
                    disabled={busy || !exceptionUntil || !control}
                    onClick={() =>
                      objectiveAction("risk_acceptance", {
                        until: new Date(exceptionUntil).toISOString(),
                        compensatingControl: control,
                      })
                    }
                  >
                    Accept risk
                  </button>
                </div>
              </>
            ) : null}
          </div>
        )}
        <label className="mt-4 block text-sm">
          Decision rationale
          <textarea
            className="mt-1 min-h-20 w-full rounded-md border bg-background p-2"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {selected.campaign ? (
          <div className="mt-3 rounded-lg border border-border/50 p-3 text-sm">
            <div className="flex items-center gap-2">
              <Activity className="size-4" />
              <b>Campaign {selected.campaign.state}</b>
            </div>
            <p className="mt-1 text-muted-foreground">
              {selected.campaign.name} · staged 1/10/50/100 rollout. Execution remains in Endpoint Remediation.
            </p>
          </div>
        ) : null}
        {selected.objective?.state === "verified" ? (
          <div className="mt-3 flex items-center gap-2 text-sm text-emerald-600">
            <CheckCircle2 className="size-4" />
            Verified by fresh post-remediation exposure assessment.
          </div>
        ) : null}
        {message ? <p className="mt-3 text-sm text-muted-foreground">{message}</p> : null}
      </div>
    </div>
  );
}

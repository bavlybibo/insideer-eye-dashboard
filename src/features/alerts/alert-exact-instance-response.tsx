"use client";

import { CheckCircle2, RefreshCw, SquareTerminal } from "lucide-react";
import { useState } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type ExactTarget = {
  processName: string;
  pid: number;
  startedAtEpochSeconds: number;
};

type CommandStatus = { id: string; state: string; verificationSummary?: string; failureReason?: string };

export function AlertExactInstanceResponse({
  agentId,
  hostname,
  target,
  currentTargetObserved,
  capabilityReady,
  policyEnabled,
  canCommand,
  canApprove,
}: {
  agentId?: string;
  hostname?: string;
  target: ExactTarget | null;
  currentTargetObserved: boolean;
  capabilityReady: boolean;
  policyEnabled: boolean;
  canCommand: boolean;
  canApprove: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [command, setCommand] = useState<CommandStatus | null>(null);
  const [message, setMessage] = useState(
    "The backend and Agent will re-verify this exact process instance before execution.",
  );
  const actionable = Boolean(
    agentId && target && currentTargetObserved && capabilityReady && policyEnabled && canCommand,
  );
  const unavailableReason = !target
    ? "Historical evidence does not contain both PID and observed start time. PID-only response is read-only."
    : !agentId
      ? "No managed Agent is bound to this detection."
      : !currentTargetObserved
        ? "This historical process instance is not present in current Agent-observed telemetry."
        : !capabilityReady
          ? "The Agent does not advertise the exact-instance response contract."
          : !policyEnabled
            ? "Terminate Process is disabled by the acknowledged Agent policy."
            : !canCommand
              ? "Your role does not authorize Agent command creation."
              : undefined;

  async function terminate() {
    if (!actionable || !agentId || !target) return;
    setPending(true);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          commandType: "terminate_process",
          reason: `Alert evidence response: terminate exact process instance on ${hostname ?? agentId}.`,
          idempotencyKey: crypto.randomUUID(),
          expiresInMinutes: 15,
          parameters: { pid: target.pid, startedAtEpochSeconds: target.startedAtEpochSeconds },
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Command request failed.");
      const created = payload?.data?.resource ?? payload?.data;
      setCommand({ id: created.id, state: created.state });
      setMessage(payload?.data?.message ?? payload?.message ?? "Command accepted for governed delivery.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Command request failed.");
    } finally {
      setPending(false);
    }
  }

  async function update(action?: "approve") {
    if (!agentId || !command) return;
    setPending(true);
    try {
      const response = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/commands/${encodeURIComponent(command.id)}`,
        action
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                action,
                reason: "Approved after reviewing alert evidence and the exact process identity.",
              }),
            }
          : undefined,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message ?? "Command status unavailable.");
      const next = payload?.data?.command ?? payload?.data?.resource ?? payload?.data;
      setCommand({
        id: next.id,
        state: next.state,
        verificationSummary: next.verificationSummary,
        failureReason: next.failureReason,
      });
      setMessage(
        next.verificationSummary ?? next.failureReason ?? `Command state: ${String(next.state).replaceAll("_", " ")}.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Command update failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusLabel tone={actionable ? "info" : "warning"}>
            {actionable ? "Exact target actionable" : "Read only"}
          </StatusLabel>
          <span className="text-xs text-muted-foreground">No manual target editing</span>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3" aria-label="Exact process target">
          <div>
            <dt className="text-xs text-muted-foreground">Process</dt>
            <dd className="mt-1 font-medium">{target?.processName ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">PID</dt>
            <dd className="mt-1 font-mono">{target?.pid ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Observed start</dt>
            <dd className="mt-1 font-mono">{target?.startedAtEpochSeconds ?? "Unavailable"}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">{unavailableReason ?? message}</p>
        {command ? (
          <p className="mt-2 text-xs" role="status">
            Command {command.id}: {command.state.replaceAll("_", " ")}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {command?.state === "approval_pending" && canApprove ? (
          <Button disabled={pending} onClick={() => void update("approve")}>
            <CheckCircle2 />
            Approve
          </Button>
        ) : null}
        {command ? (
          <Button disabled={pending} onClick={() => void update()} variant="outline">
            <RefreshCw />
            Refresh
          </Button>
        ) : null}
        <Button disabled={!actionable || pending} onClick={() => void terminate()} variant="danger">
          <SquareTerminal />
          Terminate exact instance
        </Button>
      </div>
    </div>
  );
}

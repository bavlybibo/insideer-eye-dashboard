import { CheckCircle2, RefreshCw, SquareTerminal } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  AgentCommand,
  AgentCommandTimelineEvent,
  AgentJsonObject,
  AgentJsonValue,
  AgentRestartReconnectProof,
} from "@/types/agent-control-plane";

function jsonObject(value: AgentJsonValue | undefined): AgentJsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}

function compactEvidence(value?: string) {
  if (!value) return "Not stored";
  return value.length > 24 ? `${value.slice(0, 12)}...${value.slice(-8)}` : value;
}

export function EndpointCommandFeedback({
  agentId,
  command,
  timeline,
  restartProof,
  message,
  onApprove,
  onRefresh,
}: {
  agentId: string;
  command: AgentCommand | null;
  timeline: AgentCommandTimelineEvent[];
  restartProof?: AgentRestartReconnectProof;
  message: string;
  onApprove: () => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const executionReceipt = jsonObject(command?.agentResult?.executionReceipt);
  const verified = command?.state === "completed" && Boolean(command.verificationHash);

  return (
    <div className="mt-3 rounded-xl border border-border/70 bg-background/35 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">Command feedback</span>
        {command ? (
          <StatusLabel
            tone={
              command.state === "failed"
                ? "danger"
                : verified
                  ? "success"
                  : command.state === "completed"
                    ? "warning"
                    : "info"
            }
          >
            {verified ? "verified" : command.state.replaceAll("_", " ")}
          </StatusLabel>
        ) : null}
      </div>
      <p className="mt-2 text-xs leading-4 text-muted-foreground">{message}</p>
      {command ? (
        <div className="mt-3 grid gap-3">
          {timeline.length ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Immutable command transitions">
              {timeline.map((event) => (
                <StatusLabel
                  key={event.id}
                  tone={event.newState === "failed" ? "danger" : event.newState === "completed" ? "success" : "neutral"}
                >
                  {event.newState.replaceAll("_", " ")}
                </StatusLabel>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Refresh to load immutable lifecycle transitions.</p>
          )}
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Command / audit</dt>
              <dd className="mt-0.5 break-all font-mono">{command.id}</dd>
              <dd className="mt-0.5 break-all font-mono text-muted-foreground">{command.auditReference}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Verification evidence</dt>
              <dd className="mt-0.5 font-mono" title={command.verificationHash}>
                {compactEvidence(command.verificationHash)}
              </dd>
              <dd className="mt-0.5 text-muted-foreground">
                {command.verificationSummary ?? command.failureReason ?? "Terminal result not received"}
              </dd>
            </div>
            {executionReceipt ? (
              <>
                <div>
                  <dt className="text-muted-foreground">Execution receipt</dt>
                  <dd className="mt-0.5">{String(executionReceipt.verificationState ?? "state unavailable")}</dd>
                  <dd className="mt-0.5 text-muted-foreground">
                    Target {executionReceipt.targetVerified === true ? "verified" : "not verified"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Rollback</dt>
                  <dd className="mt-0.5">
                    {executionReceipt.rollbackAvailable === true
                      ? String(executionReceipt.rollbackCommand ?? "Available")
                      : "Not reported as available"}
                  </dd>
                  <dd className="mt-0.5 text-muted-foreground">
                    Observed {String(executionReceipt.verificationObservedAt ?? "time unavailable")}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>
          {command.commandType === "restart_agent" && restartProof ? (
            <div className="rounded-lg border border-border/60 bg-card/40 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs">Post-restart heartbeat</strong>
                <StatusLabel
                  tone={
                    restartProof.state === "verified"
                      ? "success"
                      : restartProof.state === "pending"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {restartProof.state}
                </StatusLabel>
              </div>
              <p className="mt-1 text-xs leading-4 text-muted-foreground">{restartProof.statement}</p>
              {restartProof.state === "verified" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Restart counter {restartProof.baselineRestartCount} to {restartProof.observedRestartCount} ·{" "}
                  {restartProof.observedAt}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {command.state === "approval_pending" ? (
              <Button onClick={() => void onApprove()} size="sm">
                <CheckCircle2 />
                Approve
              </Button>
            ) : null}
            <Button onClick={() => void onRefresh()} size="sm" variant="outline">
              <RefreshCw />
              Refresh status
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/agents/${encodeURIComponent(agentId)}?tab=commands`}>
                <SquareTerminal /> Command history
              </Link>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

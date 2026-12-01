"use client";

import { Activity, CheckCircle2, CircleAlert, CircleDashed, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { TextEyebrow, TextMetadata, TextSecondary } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { agentSensorTone, agentStatusTone } from "@/features/agents/components/agent-visual-tokens";
import type { AgentCommandState, AgentIntegrityState, AgentSensorState } from "@/types/agent-control-plane";
import type { AgentFleetStatus } from "@/types/agent-management";

export function AgentMetric({
  label,
  value,
  detail,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  detail: string;
  icon: typeof Activity;
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
}) {
  return (
    <div className="agent-metric flex min-w-0 items-start gap-3.5 p-4" data-tone={tone}>
      <span className="agent-metric-icon grid size-9 shrink-0 place-items-center rounded-[0.7rem] bg-muted/60 text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-[12.5px] font-medium text-muted-foreground">{label}</dt>
        <dd className="mt-1 break-words text-lg font-semibold capitalize leading-tight tracking-normal text-foreground">
          {value}
        </dd>
        <TextMetadata className="mt-1 block leading-4">{detail}</TextMetadata>
      </div>
    </div>
  );
}

export function AgentSectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="agent-section-heading flex items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <TextEyebrow>{eyebrow}</TextEyebrow> : null}
        <h2 className="mt-1.5 text-[1.08rem] font-semibold tracking-[-0.025em] text-foreground">{title}</h2>
        {description ? <TextSecondary className="mt-1.5 max-w-3xl">{description}</TextSecondary> : null}
      </div>
      {action ? <div className="agent-section-action shrink-0">{action}</div> : null}
    </div>
  );
}

export function AgentStatusBadge({ status }: { status: AgentFleetStatus }) {
  return <StatusLabel tone={agentStatusTone[status]}>{status.replaceAll("_", " ")}</StatusLabel>;
}

export function AgentSensorStatusBadge({ state }: { state: AgentSensorState }) {
  return <StatusLabel tone={agentSensorTone[state]}>{state.replaceAll("_", " ")}</StatusLabel>;
}

const lifecycleSteps: Array<{ id: AgentCommandState; label: string }> = [
  { id: "approval_pending", label: "Approval" },
  { id: "queued", label: "Queued" },
  { id: "delivered", label: "Delivered" },
  { id: "acknowledged", label: "Acknowledged" },
  { id: "running", label: "Running" },
  { id: "verifying", label: "Verifying" },
  { id: "completed", label: "Completed" },
];

const commandOrder = new Map<AgentCommandState, number>([
  ["draft", -1],
  ["approval_pending", 0],
  ["approved", 0.5],
  ["queued", 1],
  ["delivered", 2],
  ["acknowledged", 3],
  ["running", 4],
  ["verifying", 5],
  ["completed", 6],
]);

export function AgentCommandLifecycle({ state }: { state: AgentCommandState }) {
  const current = commandOrder.get(state) ?? -1;
  const terminalFailure = ["failed", "cancelled", "expired", "rolled_back"].includes(state);

  if (terminalFailure) {
    return (
      <div
        className="agent-command-lifecycle-terminal flex items-center gap-2 text-danger"
        role="status"
        aria-label={"Command state: " + state.replaceAll("_", " ")}
      >
        <CircleAlert />
        <span>{state.replaceAll("_", " ")}</span>
        <span className="text-sm text-muted-foreground">Use the recorded timeline for confirmed execution stages.</span>
      </div>
    );
  }

  return (
    <div className="agent-command-lifecycle" aria-label={`Command state: ${state.replaceAll("_", " ")}`}>
      {lifecycleSteps.map((step, index) => {
        const mode =
          state === "completed"
            ? "complete"
            : terminalFailure
              ? index === Math.max(0, Math.floor(current))
                ? "failed"
                : index < current
                  ? "complete"
                  : "future"
              : index < current
                ? "complete"
                : index === Math.floor(current)
                  ? "current"
                  : "future";

        return (
          <div className="agent-command-step" data-mode={mode} key={step.id}>
            <span className="agent-command-step-dot">
              {mode === "complete" ? <CheckCircle2 /> : mode === "failed" ? <CircleAlert /> : <CircleDashed />}
            </span>
            <span>{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function AgentIntegrityNotice({ integrity, message }: { integrity: AgentIntegrityState; message?: string }) {
  const Icon = integrity === "verified" ? ShieldCheck : integrity === "failed" ? CircleAlert : CircleDashed;
  const defaultMessage =
    integrity === "verified"
      ? "The most recent integrity state is provider-observed."
      : "The interface does not claim cryptographic assurance for this state.";

  return (
    <div
      className="agent-integrity-notice mt-4 flex items-start gap-2.5 rounded-[0.8rem] border border-[var(--border-hairline)] bg-[var(--surface-quiet)] p-3.5"
      data-integrity={integrity}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div>
        <strong className="block text-sm font-semibold">
          {integrity === "verified" ? "Integrity verified" : `Integrity ${integrity}`}
        </strong>
        <TextMetadata className="mt-1 block leading-4">{message ?? defaultMessage}</TextMetadata>
      </div>
    </div>
  );
}

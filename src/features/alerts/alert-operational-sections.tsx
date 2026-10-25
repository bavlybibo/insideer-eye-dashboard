"use client";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { AlertDetailSection, AlertFacts } from "@/features/alerts/alert-detail-primitives";
import { AlertExactInstanceResponse } from "@/features/alerts/alert-exact-instance-response";
import { commandReceiptPresentation } from "@/features/alerts/detection-evidence-view-model";
import { eventDetail, eventTitle } from "@/services/endpoint-intelligence/presentation";
import type { AgentCommand } from "@/types/agent-control-plane";
import type { DetectionEvidenceReadModel } from "@/types/detection-evidence-integration";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

type ExactTarget = { processName: string; pid: number; startedAtEpochSeconds: number };

export function AlertOperationalSections({
  model,
  supportingEvents,
  agentId,
  hostname,
  exactTarget,
  currentTargetObserved,
  capabilityReady,
  policyEnabled,
  canCommand,
  canApprove,
  canViewCommands,
  latestCommand,
}: {
  model: DetectionEvidenceReadModel | null;
  supportingEvents: NormalizedTelemetryEvent[];
  agentId?: string;
  hostname?: string;
  exactTarget: ExactTarget | null;
  currentTargetObserved: boolean;
  capabilityReady: boolean;
  policyEnabled: boolean;
  canCommand: boolean;
  canApprove: boolean;
  canViewCommands: boolean;
  latestCommand?: AgentCommand;
}) {
  const receipt = latestCommand ? commandReceiptPresentation(latestCommand) : null;
  return (
    <>
      <AlertDetailSection eyebrow="7 · Causality" id="supporting-source-evidence" title="Supporting source evidence">
        <DataTable
          ariaLabel="Supporting source evidence"
          columns={[
            {
              key: "id",
              header: "Source event ID",
              cell: (event) => <span className="font-mono text-xs">{event.eventId}</span>,
            },
            { key: "time", header: "Occurred", cell: (event) => new Date(event.occurredAt).toLocaleString() },
            { key: "event", header: "Event", cell: (event) => eventTitle(event) },
            {
              key: "context",
              header: "Entity context",
              cell: (event) => event.process?.name ?? event.deviceId ?? "Not attributed",
            },
            { key: "causality", header: "Causality", cell: (event) => event.causality?.id ?? "Not present" },
            { key: "detail", header: "Detail", cell: (event) => eventDetail(event) },
          ]}
          density="compact"
          emptyState={
            <DataState
              compact
              state="no-data-window"
              title="Supporting events unavailable"
              description="The alert references no retained source events in the current retention window."
            />
          }
          getRowKey={(event) => event.eventId}
          rows={supportingEvents}
          showFieldbar={false}
        />
      </AlertDetailSection>

      <AlertDetailSection
        eyebrow="8 · Separate governed records"
        id="governed-artifacts"
        title="Related governed artifacts"
      >
        {model?.governedArtifactIds.length ? (
          <DataTable
            ariaLabel="Governed artifact references"
            columns={[
              { key: "id", header: "Artifact ID", cell: (id) => <span className="font-mono text-xs">{id}</span> },
              { key: "type", header: "Type", cell: () => "Referenced governed artifact" },
              { key: "state", header: "Availability", cell: () => "Metadata not resolved in D3" },
            ]}
            density="compact"
            getRowKey={(id) => id}
            rows={model.governedArtifactIds}
            showFieldbar={false}
          />
        ) : (
          <DataState
            compact
            state="not-collected"
            title="No governed artifact references"
            description="No separate governed artifact IDs are bound to this evidence record. Analytic evidence remains immutable."
          />
        )}
      </AlertDetailSection>

      <AlertDetailSection eyebrow="9 · Governed action" id="exact-instance-response" title="Exact-instance response">
        <AlertExactInstanceResponse
          agentId={agentId}
          canApprove={canApprove}
          canCommand={canCommand}
          capabilityReady={capabilityReady}
          currentTargetObserved={currentTargetObserved}
          hostname={hostname}
          policyEnabled={policyEnabled}
          target={exactTarget}
        />
      </AlertDetailSection>

      <AlertDetailSection eyebrow="10 · Backend truth" id="response-receipt" title="Response receipt and outcome">
        {latestCommand && receipt ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel tone={receipt.tone}>{receipt.label}</StatusLabel>
              <span className="text-xs text-muted-foreground">
                Strong success requires backend verification and exact-target receipt verification.
              </span>
            </div>
            <AlertFacts
              items={[
                { label: "Command ID", value: latestCommand.id },
                {
                  label: "Requested target",
                  value: `PID ${String(latestCommand.parameters.pid)} / start ${String(latestCommand.parameters.startedAtEpochSeconds)}`,
                },
                { label: "State", value: latestCommand.state.replaceAll("_", " ") },
                {
                  label: "Approval",
                  value: latestCommand.approval?.approved
                    ? `Approved · ${latestCommand.approval.approvalId}`
                    : "Not approved / not required",
                },
                { label: "Verification summary", value: latestCommand.verificationSummary ?? "Not reported" },
                {
                  label: "Exact target verification",
                  value: receipt.targetVerified
                    ? `Verified · ${receipt.verificationState}`
                    : `Not verified · ${receipt.verificationState}`,
                },
                { label: "Failure reason", value: latestCommand.failureReason ?? "None reported" },
                {
                  label: "Completion",
                  value: latestCommand.completedAt
                    ? new Date(latestCommand.completedAt).toLocaleString()
                    : "Not completed",
                },
              ]}
            />
          </>
        ) : (
          <DataState
            compact
            state={canViewCommands ? "no-data-window" : "permission-denied"}
            title={
              canViewCommands ? "No exact-target response receipt" : "Response receipts require Agent command access"
            }
            description={
              canViewCommands
                ? "No terminate-process command is bound to this exact PID and observed start time."
                : "The detection remains viewable, but command receipt details are outside your current permissions."
            }
          />
        )}
      </AlertDetailSection>
    </>
  );
}

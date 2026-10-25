"use client";

import type { KeyboardEvent } from "react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import {
  completenessPresentation,
  integrityPresentation,
  providerTruthPresentation,
} from "@/features/alerts/detection-evidence-view-model";
import { formatUtcDateTime } from "@/lib/format";
import type { OperationalAlert, OperationalAlertStatus } from "@/types/operational-alert";

export function severityTone(severity: OperationalAlert["severity"]) {
  if (severity === "critical") return "danger" as const;
  if (severity === "high" || severity === "medium") return "warning" as const;
  return "info" as const;
}

export function statusTone(status: OperationalAlertStatus) {
  if (status === "resolved") return "success" as const;
  if (status === "investigating") return "info" as const;
  if (status === "suppressed") return "neutral" as const;
  return "warning" as const;
}

function compactAge(value: string, referenceTime: string) {
  const elapsed = Math.max(0, new Date(referenceTime).getTime() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function EvidenceTruth({
  alert,
  field,
}: {
  alert: OperationalAlert;
  field: "integrity" | "completeness" | "provider";
}) {
  const evidence = alert.detectionEvidence;
  if (!evidence) {
    return (
      <StatusLabel tone={alert.evidenceAvailability === "expected_unavailable" ? "danger" : "neutral"}>
        {alert.evidenceAvailability === "expected_unavailable" ? "Unavailable" : "Legacy"}
      </StatusLabel>
    );
  }
  const presentation =
    field === "integrity"
      ? integrityPresentation(evidence.integrityState)
      : field === "completeness"
        ? completenessPresentation(evidence.completeness)
        : providerTruthPresentation(evidence.truthState, evidence.providerState);
  return <StatusLabel tone={presentation.tone}>{presentation.label}</StatusLabel>;
}

export function AlertsQueueTable({
  alerts,
  visible,
  current,
  onSelect,
  density,
  referenceTime,
}: {
  alerts: OperationalAlert[];
  visible: OperationalAlert[];
  current?: OperationalAlert;
  onSelect: (fingerprint: string) => void;
  density: "comfortable" | "dense";
  referenceTime: string;
}) {
  function moveSelection(event: KeyboardEvent<HTMLElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || !visible.length) return;
    if ((event.target as HTMLElement).matches("input,textarea,select,button,a")) return;
    event.preventDefault();
    const index = Math.max(
      0,
      visible.findIndex((alert) => alert.fingerprint === current?.fingerprint),
    );
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? visible.length - 1
          : event.key === "ArrowDown"
            ? Math.min(visible.length - 1, index + 1)
            : Math.max(0, index - 1);
    onSelect(visible[next].fingerprint);
  }
  return (
    <main
      aria-label="Detection queue keyboard navigation"
      className={`alerts-queue-scroll is-${density} min-w-0 overflow-auto border border-border/70 bg-card/45`}
      onKeyDown={moveSelection}
      tabIndex={0}
    >
      <DataTable<OperationalAlert>
        ariaLabel="Detection queue"
        columns={[
          {
            key: "severity",
            header: "Severity",
            cell: (alert) => <StatusLabel tone={severityTone(alert.severity)}>{alert.severity}</StatusLabel>,
          },
          {
            key: "detection",
            header: "Detection",
            cell: (alert) => (
              <button
                className="soc-table-primary"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(alert.fingerprint);
                }}
                type="button"
              >
                <strong>{alert.title}</strong>
                <span>
                  {alert.detectionEvidence
                    ? `${alert.detectionEvidence.ruleId} · v${alert.detectionEvidence.ruleVersion}`
                    : alert.source}
                </span>
              </button>
            ),
          },
          {
            key: "entity",
            header: "Endpoint / entity",
            cell: (alert) => (
              <span className="alerts-entity-cell">
                <strong>{alert.deviceId ?? alert.destination ?? "Unlinked"}</strong>
                <small>{alert.userDisplayName ?? alert.processName ?? alert.userId ?? "No secondary entity"}</small>
              </span>
            ),
          },
          {
            key: "integrity",
            header: "Integrity",
            priority: "primary",
            cell: (alert) => <EvidenceTruth alert={alert} field="integrity" />,
          },
          {
            key: "completeness",
            header: "Completeness",
            priority: "primary",
            cell: (alert) => <EvidenceTruth alert={alert} field="completeness" />,
          },
          {
            key: "provider",
            header: "Provider truth",
            priority: "primary",
            cell: (alert) => <EvidenceTruth alert={alert} field="provider" />,
          },
          {
            key: "attack",
            header: "ATT&CK",
            cell: (alert) =>
              alert.detectionEvidence?.attackTechniqueIds.length
                ? alert.detectionEvidence.attackTechniqueIds.slice(0, 2).join(", ")
                : "Not mapped",
          },
          {
            key: "response",
            header: "Response",
            priority: "primary",
            cell: (alert) => (
              <StatusLabel tone={alert.responseState === "unavailable" ? "neutral" : "info"}>
                {alert.responseState.replaceAll("_", " ")}
              </StatusLabel>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (alert) => <StatusLabel tone={statusTone(alert.status)}>{alert.status}</StatusLabel>,
          },
          {
            key: "lastSeen",
            header: "Age",
            cell: (alert) => (
              <time dateTime={alert.lastObservedAt} title={formatUtcDateTime(alert.lastObservedAt)}>
                {compactAge(alert.lastObservedAt, referenceTime)}
              </time>
            ),
          },
        ]}
        density={density === "dense" ? "dense" : "compact"}
        emptyState={
          <DataState
            state={alerts.length ? "no-results" : "observed-zero"}
            title={alerts.length ? "No detections match this view" : "0 detections observed"}
            description={
              alerts.length
                ? "Detection records exist in scope, but none match the current queue view or search."
                : "The detection pipeline is available and returned zero detection records in this scope. This is not a provider-unavailable state."
            }
          />
        }
        getRowKey={(alert) => alert.fingerprint}
        onRowClick={(alert) => onSelect(alert.fingerprint)}
        rowAriaSelected={(alert) => current?.fingerprint === alert.fingerprint}
        rowClassName={(alert) => (current?.fingerprint === alert.fingerprint ? "is-selected" : undefined)}
        rows={visible}
        showFieldbar={false}
      />
    </main>
  );
}

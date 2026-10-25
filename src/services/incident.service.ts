import "server-only";

import { getInsiderRiskRepository } from "@/repositories/insider-risk.repository.factory";
import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import type { EntityScope } from "@/types/tenancy";
import type { InsiderIncident, ResponseAction } from "@/types/insider-risk";
import type { Incident, IncidentCenterData, IncidentResponseAction } from "@/types/incident";

function mapResponseAction(action: ResponseAction): IncidentResponseAction {
  return {
    id: action.id,
    type: action.type,
    state: action.state,
    reason: action.reason,
    target: action.target,
    provider: action.provider,
    commandId: action.commandId,
    requestedAt: action.requestedAt,
    updatedAt: action.updatedAt,
    requestedBy: action.requestedBy,
    approvedBy: action.approvedBy,
    acknowledgement: action.acknowledgement,
    executionResult: action.executionResult,
    verificationEvidenceIds: action.verificationEvidenceIds,
    failureReason: action.failureReason,
    rollbackInformation: action.rollbackInformation,
    stateHistory: (
      action.stateHistory ?? [
        {
          state: action.state,
          occurredAt: action.updatedAt,
          actor: action.approvedBy?.name ?? action.requestedBy.name,
          source: action.commandId ? "provider" : "user",
          detail: "Legacy action record without state-by-state history.",
        },
      ]
    ).map((entry) => ({ ...entry })),
  };
}
function withAssigneeOptions(incident: Incident): Incident {
  return { ...incident, availableAssignees: ["Unassigned"] };
}

function ageMinutes(timestamp: string) {
  return Math.max(0, Math.round((Date.now() - new Date(timestamp).getTime()) / 60_000));
}

async function mapInsiderIncident(record: InsiderIncident): Promise<Incident> {
  const repository = getInsiderRiskRepository();
  const [evidence, responseActions] = await Promise.all([
    repository.listEvidence(record, record.id),
    repository.listResponseActions(record, record.id),
  ]);
  const userLabel = record.relatedUserId ?? "Pseudonymized user";
  const deviceLabel = record.relatedDeviceId ?? "Device attribution pending";
  const isSimulated = record.truthState === "simulated";
  const confidence = Math.max(35, Math.min(98, record.evidenceCompleteness));

  return withAssigneeOptions({
    id: record.id,
    title: record.title,
    summary: record.summary,
    severity: record.severity,
    priority:
      record.severity === "critical"
        ? "p1"
        : record.severity === "high"
          ? "p2"
          : record.severity === "medium"
            ? "p3"
            : "p4",
    status: record.status === "resolved" && record.disposition === "false_positive" ? "false-positive" : record.status,
    category:
      record.category === "data_protection"
        ? "data-protection"
        : record.category === "identity"
          ? "identity"
          : record.category === "endpoint"
            ? "policy"
            : "policy",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ageMinutes: ageMinutes(record.createdAt),
    assignee: record.ownerId ?? "Unassigned",
    assigneeInitials: record.ownerId ? record.ownerId.slice(0, 2).toUpperCase() : "—",
    department: "Insider Risk Review",
    businessImpact:
      record.severity === "critical"
        ? "critical"
        : record.severity === "high"
          ? "high"
          : record.severity === "medium"
            ? "medium"
            : "low",
    confidence,
    affectedUsers: record.relatedUserId ? 1 : 0,
    affectedDevices: record.relatedDeviceId ? 1 : 0,
    signals: record.eventIds.length,
    source: `${record.source} · ${isSimulated ? "Simulated" : "Provider observed"}`,
    rootCauseHypothesis:
      "A deterministic rule matched security metadata. Review the linked evidence and contextual factors before assigning intent or disposition.",
    hypothesisSource: "platform_correlation",
    hypothesisGroundedSourceCount: evidence.length,
    hypothesisHumanReviewRequired: true,
    blastRadius: `${record.relatedUserId ? "1 identity" : "identity unknown"} · ${record.relatedDeviceId ? "1 device" : "device unknown"}`,
    decisionNeeded:
      record.evidenceCompleteness < 80
        ? "Collect missing attribution before high-impact response."
        : "Review evidence and prepare a governed response if the policy violation is confirmed.",
    assignedTeam: record.assignedTeam ?? "security_operations",
    nextAction:
      record.nextAction ??
      (record.status === "resolved" ? "No active case action." : "Assign an owner and review linked evidence."),
    blocker: record.blocker,
    verificationState: record.verificationState ?? (record.status === "resolved" ? "verified" : "pending"),
    entities: [
      ...(record.relatedUserId
        ? [
            {
              id: record.relatedUserId,
              name: userLabel,
              type: "user" as const,
              subtitle: "Identity associated with normalized telemetry",
              riskLevel: record.severity,
            },
          ]
        : []),
      ...(record.relatedDeviceId
        ? [
            {
              id: record.relatedDeviceId,
              name: deviceLabel,
              type: "device" as const,
              subtitle: "Endpoint associated with normalized telemetry",
              riskLevel: record.severity,
            },
          ]
        : []),
      ...(record.operationalContext?.processEntityId
        ? [
            {
              id: record.operationalContext.processEntityId,
              name: "Exact process evidence",
              type: "application" as const,
              subtitle: record.operationalContext.behaviorTruthClass ?? "Process-linked behavior",
              riskLevel: record.severity,
            },
          ]
        : []),
      ...(record.operationalContext?.usbDeviceHash
        ? [
            {
              id: record.operationalContext.usbDeviceHash,
              name: "Removable device evidence",
              type: "usb" as const,
              subtitle: record.operationalContext.behaviorTruthClass ?? "USB-linked behavior",
              riskLevel: record.severity,
            },
          ]
        : []),
      ...(record.operationalContext?.networkIndicator
        ? [
            {
              id: record.operationalContext.networkIndicator,
              name: record.operationalContext.networkIndicator,
              type: "domain" as const,
              subtitle: "Network indicator linked from source evidence",
              riskLevel: record.severity,
            },
          ]
        : []),
      ...(record.operationalContext?.fileIdentityHash
        ? [
            {
              id: record.operationalContext.fileIdentityHash,
              name: "File identity evidence",
              type: "file" as const,
              subtitle: record.operationalContext.behaviorTruthClass ?? "File-linked behavior",
              riskLevel: record.severity,
            },
          ]
        : []),
    ],
    evidence: evidence.map((item) => ({
      id: item.id,
      title: item.title,
      source: `${item.source} · ${item.truthState.replaceAll("_", " ")}`,
      capturedAt: item.observedAt,
      summary: item.summary,
      confidence: item.confidence,
      type:
        item.type === "provider_result" ? "telemetry" : record.category === "data_protection" ? "file" : "telemetry",
    })),
    timeline: [
      ...evidence.map((item) => ({
        id: `timeline_${item.id}`,
        title: item.title,
        description: item.summary,
        occurredAt: item.observedAt,
        actor: item.source,
        tone: item.truthState === "simulated" ? ("info" as const) : ("warning" as const),
      })),
      {
        id: `timeline_${record.id}`,
        title: "Incident created from stored evidence",
        description:
          "The platform linked the normalized event, deterministic rule match, and explainable risk assessment. No response is marked executed.",
        occurredAt: record.createdAt,
        actor: "Privacy-first incident orchestrator",
        tone: "warning",
      },
    ],
    attackPath: [
      {
        id: `${record.id}_user`,
        label: userLabel,
        type: "identity",
        state: "observed",
        detail: record.relatedUserId ? "Attributed identity" : "Attribution incomplete",
        occurredAt: record.createdAt,
        source: record.source,
        confidence,
        entityIds: record.relatedUserId ? [record.relatedUserId] : [],
        eventIds: record.eventIds,
        evidenceIds: evidence.map((item) => item.id),
      },
      {
        id: `${record.id}_device`,
        label: deviceLabel,
        type: "device",
        state: "observed",
        detail: record.relatedDeviceId ? "Attributed endpoint" : "Endpoint context incomplete",
        occurredAt: evidence[0]?.observedAt ?? record.createdAt,
        source: evidence[0]?.source ?? record.source,
        confidence: evidence[0]?.confidence ?? confidence,
        entityIds: record.relatedDeviceId ? [record.relatedDeviceId] : [],
        eventIds: record.eventIds,
        evidenceIds: evidence.map((item) => item.id),
      },
      {
        id: `${record.id}_event`,
        label: record.title,
        type: "action",
        state: "observed",
        detail: `${record.eventIds.length} stored event reference(s)`,
        occurredAt: evidence.at(-1)?.observedAt ?? record.createdAt,
        source: evidence.at(-1)?.source ?? record.source,
        confidence: Math.min(...evidence.map((item) => item.confidence), confidence),
        eventIds: record.eventIds,
        evidenceIds: evidence.map((item) => item.id),
      },
    ],
    responseActions: responseActions.map(mapResponseAction),
    recommendations: [
      {
        id: `${record.id}_monitor`,
        title: "Increase monitoring",
        description: "Prepare a governed request to collect additional metadata without recording private content.",
        expectedResult: "Improve evidence completeness before a destructive action.",
        riskReduction: 12,
        reversible: true,
        requiresApproval: false,
      },
      {
        id: `${record.id}_review`,
        title: "Request manager or security review",
        description: "Escalate the evidence package to an accountable human reviewer.",
        expectedResult: "Document a disposition and next owner.",
        riskReduction: 8,
        reversible: true,
        requiresApproval: false,
      },
    ],
  });
}

export async function getIncidentCenterData(scope?: EntityScope): Promise<IncidentCenterData> {
  const observedAt = new Date().toISOString();
  const empty: IncidentCenterData = {
    metadata: {
      truthState: scope ? "live" : "unavailable",
      provider: "Native Agent + privacy-first incident engine",
      observedAt,
      signalsCorrelatedAt: observedAt,
    },
    summary: { open: 0, critical: 0, investigating: 0, contained: 0, meanTimeToContain: "Not available", slaAtRisk: 0 },
    summaryNotes: {
      open: "Provider-backed incidents",
      critical: "Critical unresolved incidents",
      investigating: "Active human review",
      contained: "Contained incidents",
      meanTimeToContain: "Requires completed response history",
      slaAtRisk: "Open case SLA is at risk at 80% consumed or breached",
    },
    incidents: [],
    filterOptions: {
      severities: ["critical", "high", "medium", "low"],
      statuses: ["new", "investigating", "contained", "monitoring", "resolved", "false-positive"],
      categories: ["malware", "data-protection", "identity", "network", "vulnerability", "policy"],
      assignees: ["Unassigned"],
    },
  };
  if (!scope) return empty;
  const generated = await getInsiderRiskRepository().listIncidents(scope);
  const mapped = await Promise.all(generated.map(mapInsiderIncident));
  const sql = getPostgresClient();
  const caseRows = await withRlsScope(
    sql,
    scope,
    (tx) => tx<
      {
        opened_at: Date | string;
        sla_due_at: Date | string;
        sla_target_minutes: number;
      }[]
    >`
    select opened_at, sla_due_at, sla_target_minutes
    from incident_cases
    where state='open'
  `,
  );
  const now = Date.now();
  const slaAtRisk = caseRows.filter((row) => {
    const openedAt = new Date(row.opened_at).getTime();
    const dueAt = new Date(row.sla_due_at).getTime();
    const elapsed = Math.max(0, (now - openedAt) / 60_000);
    const consumed = elapsed / Math.max(1, Number(row.sla_target_minutes));
    return now > dueAt || consumed >= 0.8;
  }).length;

  empty.incidents = mapped;
  empty.summary = {
    ...empty.summary,
    open: mapped.filter((item) => !["resolved", "false-positive"].includes(item.status)).length,
    critical: mapped.filter(
      (item) => item.severity === "critical" && !["resolved", "false-positive"].includes(item.status),
    ).length,
    investigating: mapped.filter((item) => item.status === "investigating").length,
    contained: mapped.filter((item) => item.status === "contained").length,
    slaAtRisk,
  };
  return empty;
}

export async function getIncidentById(incidentId: string, scope?: EntityScope): Promise<Incident | null> {
  if (scope) {
    const generated = await getInsiderRiskRepository().getIncident(scope, incidentId);
    if (generated) return mapInsiderIncident(generated);
  }
  if (scope) return null;
  return null;
}

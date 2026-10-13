import { ArrowLeft, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { DecisionStrip, TruthBar, type ReadinessStatus } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { hasPermission } from "@/config/rbac";
import { AlertEvidenceSections } from "@/features/alerts/alert-evidence-sections";
import { AlertInvestigationContext } from "@/features/alerts/alert-investigation-context";
import { AlertOperationalSections } from "@/features/alerts/alert-operational-sections";
import {
  commandTargetsExactProcess,
  completenessPresentation,
  integrityPresentation,
  providerTruthPresentation,
} from "@/features/alerts/detection-evidence-view-model";
import { exactProcessResponseCompatibility } from "@/lib/agents/capabilities";
import { exactProcessInstanceTargetFromObservation } from "@/lib/agents/exact-process-instance";
import { requirePagePermission } from "@/lib/auth/page-authorization";
import { getAgentDetail } from "@/services/agent-control-plane.service";
import { getAlertDetectionEvidenceReadModel } from "@/services/detection-evidence.service";
import { buildEndpointActivity, getEndpointSnapshot } from "@/services/endpoint-intelligence.shared";
import { enrichOperationalAlertsWithIdentity } from "@/services/operational-alert-identity.service";
import { listOperationalAlerts } from "@/services/operational-alert.service";
import { getUserManagementData } from "@/services/user.service";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ fingerprint: string }> }) {
  const user = await requirePagePermission("incidents.view");
  if (!user) redirect("/login");
  if (!hasPermission(user.role, "incidents.view")) redirect("/unauthorized");
  const { fingerprint } = await params;
  const [snapshot, directory] = await Promise.all([getEndpointSnapshot(user, 10_000), getUserManagementData(user)]);
  const center = enrichOperationalAlertsWithIdentity(
    await listOperationalAlerts(user, 10_000, snapshot),
    directory.users,
  );
  const alert = center.alerts.find((item) => item.fingerprint === decodeURIComponent(fingerprint));
  if (!alert) notFound();

  const model = alert.detectionEvidence
    ? await getAlertDetectionEvidenceReadModel(user, alert.detectionEvidence.alertEventId)
    : null;
  const agentDetail =
    alert.agentId && hasPermission(user.role, "agents.view") ? await getAgentDetail(user, alert.agentId) : null;
  const currentActivity = buildEndpointActivity(
    snapshot.events.filter((event) => event.deviceId === alert.deviceId && event.truthState === "provider_observed"),
  );
  const pid = model?.sourceEvent.process?.pid;
  const startedAtEpochSeconds = model?.sourceEvent.process?.startedAtEpochSeconds;
  const exactTarget =
    Number.isInteger(pid) &&
    Number(pid) > 4 &&
    Number.isInteger(startedAtEpochSeconds) &&
    Number(startedAtEpochSeconds) > 0
      ? {
          processName: model?.sourceEvent.process?.name ?? "Unknown process",
          pid: Number(pid),
          startedAtEpochSeconds: Number(startedAtEpochSeconds),
        }
      : null;
  const currentTargetObserved = exactTarget
    ? exactProcessInstanceTargetFromObservation(currentActivity.currentProcesses, exactTarget.pid)
        ?.startedAtEpochSeconds === exactTarget.startedAtEpochSeconds
    : false;
  const canViewCommands = hasPermission(user.role, "agents.command.view");
  const relatedCommands =
    exactTarget && canViewCommands
      ? (agentDetail?.commands ?? []).filter((command) => commandTargetsExactProcess(command, exactTarget))
      : [];
  const latestCommand = relatedCommands.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
  const eventById = new Map(snapshot.events.map((event) => [event.eventId, event]));
  const supportingEvents: NormalizedTelemetryEvent[] = (
    model
      ? [
          model.sourceEvent,
          ...alert.eventIds
            .map((id) => eventById.get(id))
            .filter((event): event is NormalizedTelemetryEvent => Boolean(event)),
        ]
      : alert.eventIds
          .map((id) => eventById.get(id))
          .filter((event): event is NormalizedTelemetryEvent => Boolean(event))
  ).filter((event, index, items) => items.findIndex((candidate) => candidate.eventId === event.eventId) === index);
  const integrity = model ? integrityPresentation(model.evidence.integrityState) : null;
  const completeness = model ? completenessPresentation(model.evidence.completeness) : null;
  const providerTruth = model
    ? providerTruthPresentation(model.evidence.truthState, model.evidence.providerQuality.providerState)
    : null;
  const capabilityReady = agentDetail ? exactProcessResponseCompatibility(agentDetail.agent).compatible : false;
  const policyEnabled = agentDetail?.policy.dashboardControls.allowTerminateProcess === true;
  const canCommand = hasPermission(user.role, "agents.command.create");
  const canApprove = hasPermission(user.role, "agents.manage");
  const readinessStatus: ReadinessStatus =
    !model || !exactTarget
      ? "UNVERIFIED"
      : !currentTargetObserved
        ? "STALE TARGET"
        : !capabilityReady || !policyEnabled || !canCommand
          ? "BLOCKED"
          : latestCommand?.state === "approval_pending"
            ? "APPROVAL REQUIRED"
            : "READY";

  return (
    <PageContainer className="pb-16">
      <header className="border-b border-border/70 pb-6">
        <Button asChild size="sm" variant="ghost">
          <Link href="/alerts">
            <ArrowLeft />
            Alert queue
          </Link>
        </Button>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-4xl">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Detection decision</p>
            <h1 className="mt-2 text-3xl font-semibold">{alert.title}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{alert.summary}</p>
          </div>
          <StatusLabel tone={alert.severity === "critical" ? "danger" : "warning"}>
            <ShieldAlert className="size-3.5" />
            {alert.severity}
          </StatusLabel>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div>
            <span className="text-xs text-muted-foreground">Lifecycle</span>
            <strong className="mt-1 block text-sm">{alert.status}</strong>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Rule</span>
            <strong className="mt-1 block text-sm">
              {model
                ? `${model.evidence.ruleId} / ${model.evidence.ruleVersion} · ${model.evidence.ruleMode}`
                : "Legacy unavailable"}
            </strong>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Risk</span>
            <strong className="mt-1 block text-sm">
              {model ? `${model.evidence.riskScore} · ${model.evidence.riskLevel}` : "Not structured"}
            </strong>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Integrity</span>
            <div className="mt-1">
              {integrity ? (
                <StatusLabel tone={integrity.tone}>{integrity.label}</StatusLabel>
              ) : (
                <StatusLabel tone="neutral">Legacy</StatusLabel>
              )}
            </div>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Completeness</span>
            <div className="mt-1">
              {completeness ? (
                <StatusLabel tone={completeness.tone}>{completeness.label}</StatusLabel>
              ) : (
                <StatusLabel tone="neutral">Unavailable</StatusLabel>
              )}
            </div>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Provider truth</span>
            <div className="mt-1">
              {providerTruth ? (
                <StatusLabel tone={providerTruth.tone}>{providerTruth.label}</StatusLabel>
              ) : (
                <StatusLabel tone="neutral">Historical legacy</StatusLabel>
              )}
            </div>
          </div>
          <div>
            <span className="text-xs text-muted-foreground">Observed</span>
            <strong className="mt-1 block text-sm">
              {new Date(model?.evidence.observationTime ?? alert.lastObservedAt).toLocaleString()}
            </strong>
          </div>
        </div>
      </header>

      <TruthBar
        label="Detection decision truth"
        items={[
          {
            label: "Integrity",
            value: integrity?.label ?? "Legacy",
            state: integrity?.tone === "success" ? "verified" : integrity?.tone === "danger" ? "danger" : "warning",
          },
          {
            label: "Completeness",
            value: completeness?.label ?? "Unavailable",
            state:
              completeness?.tone === "success" ? "verified" : completeness?.tone === "info" ? "simulated" : "warning",
          },
          {
            label: "Provider truth",
            value: providerTruth?.label ?? "Historical legacy",
            state:
              providerTruth?.tone === "success" ? "verified" : providerTruth?.tone === "info" ? "simulated" : "warning",
          },
          {
            label: "Evidence binding",
            value: model ? "DetectionEvidenceV1" : "Unavailable",
            state: model ? "verified" : "unavailable",
          },
          {
            label: "Response readiness",
            value: readinessStatus,
            state:
              readinessStatus === "READY" ? "verified" : readinessStatus === "UNVERIFIED" ? "unavailable" : "warning",
          },
        ]}
      />

      <DecisionStrip
        label="Decision strip"
        title={
          integrity?.tone === "danger"
            ? "Do not rely on this evidence for response"
            : readinessStatus === "READY"
              ? "Verified evidence and a current exact target support response"
              : "Investigate the evidence and readiness blockers before response"
        }
        description={
          model
            ? `${model.evidence.ruleId} / ${model.evidence.ruleVersion} produced ${model.evidence.riskScore} ${model.evidence.riskLevel} risk from ${model.evidence.matchedFactors.length} typed factors.`
            : "This historical alert has no resolved DetectionEvidenceV1 authority. Retained alert events remain visible for compatibility only."
        }
        tone={integrity?.tone === "danger" ? "danger" : readinessStatus === "READY" ? "verified" : "warning"}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="#exact-instance-response">Review response preflight</Link>
          </Button>
        }
      />

      <div className="alert-investigation-layout">
        <main className="alert-investigation-canvas">
          {!model ? (
            <section className="py-7">
              <DataState
                state={alert.evidenceAvailability === "expected_unavailable" ? "provider-unavailable" : "not-collected"}
                title={
                  alert.evidenceAvailability === "expected_unavailable"
                    ? "Structured evidence expected but unavailable"
                    : "Structured DetectionEvidenceV1 unavailable for this historical alert"
                }
                description={
                  alert.evidenceAvailability === "expected_unavailable"
                    ? "The alert declares a structured evidence binding, but the verified D2 read model did not resolve it. No evidence authority has been inferred from telemetry metadata."
                    : "This compatibility view uses retained alert events only. It does not fabricate or mark structured evidence as verified."
                }
              />
            </section>
          ) : (
            <AlertEvidenceSections agentDetail={agentDetail} model={model} />
          )}

          <AlertOperationalSections
            agentId={alert.agentId}
            canApprove={canApprove}
            canCommand={canCommand}
            canViewCommands={canViewCommands}
            capabilityReady={capabilityReady}
            currentTargetObserved={currentTargetObserved}
            exactTarget={exactTarget}
            hostname={agentDetail?.agent.hostname}
            latestCommand={latestCommand}
            model={model}
            policyEnabled={policyEnabled}
            supportingEvents={supportingEvents}
          />
        </main>

        <AlertInvestigationContext
          alert={alert}
          canCommand={canCommand}
          capabilityReady={capabilityReady}
          currentTargetObserved={currentTargetObserved}
          exactTarget={exactTarget}
          latestCommand={latestCommand}
          model={model}
          policyEnabled={policyEnabled}
          readinessStatus={readinessStatus}
        />
      </div>
    </PageContainer>
  );
}

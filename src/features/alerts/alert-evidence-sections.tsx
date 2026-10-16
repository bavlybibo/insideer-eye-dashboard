"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";

import { DualTimeTruth, ForensicDepth } from "@/components/experience/security-truth";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import { AlertDetailSection, AlertFacts } from "@/features/alerts/alert-detail-primitives";
import { completenessPresentation, integrityPresentation } from "@/features/alerts/detection-evidence-view-model";
import type { AgentDetail } from "@/types/agent-control-plane";
import type { DetectionEvidenceReadModel } from "@/types/detection-evidence-integration";

export function AlertEvidenceSections({
  model,
  agentDetail,
}: {
  model: DetectionEvidenceReadModel;
  agentDetail: AgentDetail | null;
}) {
  const integrity = integrityPresentation(model.evidence.integrityState);
  const completeness = completenessPresentation(model.evidence.completeness);
  const behavior = model.sourceEvent.behavior;
  return (
    <>
      <AlertDetailSection eyebrow="2 · Integrity" id="evidence-integrity" title="Evidence integrity">
        <div className="flex flex-wrap items-center gap-3">
          <StatusLabel tone={integrity.tone}>{integrity.label}</StatusLabel>
          <span className="text-sm">{model.evidence.evidenceId}</span>
          <span className="text-xs text-muted-foreground">{model.evidence.schemaVersion}</span>
        </div>
        <ForensicDepth summary="Inspect evidence binding and canonical hash">
          <AlertFacts
            items={[
              { label: "Evidence ID", value: model.evidence.evidenceId },
              { label: "Schema", value: model.evidence.schemaVersion },
              {
                label: "Content SHA-256",
                value: <span className="font-mono text-xs">{model.evidence.contentSha256}</span>,
              },
              { label: "Integrity state", value: <StatusLabel tone={integrity.tone}>{integrity.label}</StatusLabel> },
              { label: "Source event", value: model.evidence.sourceEventId },
              { label: "Agent session", value: model.evidence.agentSessionId ?? "Not present" },
              { label: "Source sequence", value: model.evidence.sourceSequenceNumber ?? "Not present" },
              { label: "Causality", value: model.evidence.causalityId ?? "Not present" },
            ]}
          />
        </ForensicDepth>
      </AlertDetailSection>
      <AlertDetailSection eyebrow="3 · Detection-time snapshot" id="provider-truth" title="Frozen provider truth">
        <p className="mb-4 text-xs text-muted-foreground">
          Current sensor state is shown separately and never replaces the frozen detection-time snapshot.
        </p>
        <DualTimeTruth
          detection={{
            observedAt: model.evidence.providerQuality.qualityObservedAt ?? model.evidence.observationTime,
            state:
              model.evidence.truthState === "simulated"
                ? "simulated"
                : model.evidence.providerQuality.providerState === "active" &&
                    model.evidence.truthState === "provider_observed"
                  ? "verified"
                  : "warning",
            facts: [
              { label: "Provider", value: model.evidence.providerQuality.providerId },
              { label: "Provider state", value: model.evidence.providerQuality.providerState.replaceAll("_", " ") },
              { label: "Collection", value: model.evidence.providerQuality.collectionMode.replaceAll("_", " ") },
              {
                label: "Coverage",
                value: `${model.evidence.providerQuality.coverage} · ${model.evidence.providerQuality.coverageScope}`,
              },
              { label: "Loss counter", value: model.evidence.providerQuality.lossCounter },
              { label: "Restart counter", value: model.evidence.providerQuality.restartCounter },
              { label: "Behavior truth", value: behavior?.truthClass?.replaceAll("_", " ") ?? "Legacy event contract" },
              {
                label: "Operation semantics",
                value: behavior?.operationSemantics?.replaceAll("_", " ") ?? "Not present",
              },
              { label: "Behavior provider", value: behavior?.provider ?? "Not present" },
              { label: "File identity", value: behavior?.fileIdentity?.nativeFileIdHash ?? "Not present" },
              {
                label: "Origin evidence",
                value: behavior?.originEvidence?.internetOriginMetadata
                  ? `Internet-zone metadata · zone ${behavior.originEvidence.zoneId ?? "unknown"}`
                  : "Not observed",
              },
            ],
          }}
          current={{
            observedAt: agentDetail?.agent.lastHeartbeatAt,
            state: !agentDetail
              ? "unavailable"
              : agentDetail.agent.status === "healthy" && agentDetail.agent.telemetryState === "streaming"
                ? "verified"
                : "warning",
            facts: [
              { label: "Current sensor state", value: agentDetail?.agent.status ?? "Unavailable" },
              { label: "Telemetry", value: agentDetail?.agent.telemetryState ?? "Unavailable" },
              { label: "Agent version", value: agentDetail?.agent.version ?? "Unavailable" },
              { label: "Current policy", value: agentDetail?.agent.policyState ?? "Unavailable" },
            ],
          }}
        />
      </AlertDetailSection>
      <AlertDetailSection eyebrow="4 · Collection quality" id="completeness" title="Completeness and missing evidence">
        <StatusLabel tone={completeness.tone}>{completeness.label}</StatusLabel>
        {model.evidence.missingEvidence.length ? (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {model.evidence.missingEvidence.map((reason) => (
              <li className="border-l-2 border-warning pl-3 text-sm" key={reason}>
                {reason.replaceAll("_", " ")}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No typed missing-evidence reasons were recorded.</p>
        )}
      </AlertDetailSection>
      <AlertDetailSection eyebrow="5 · Analytic proof" id="analytic-proof" title="Why this rule fired">
        <AlertFacts
          items={[
            { label: "Category", value: model.evidence.category },
            { label: "Action", value: model.evidence.action },
            { label: "Outcome", value: model.evidence.outcome },
            { label: "Kind / dataset", value: `${model.evidence.kind} · ${model.evidence.dataset}` },
            { label: "Rule mode", value: model.evidence.ruleMode },
            { label: "Observed", value: new Date(model.evidence.observationTime).toLocaleString() },
          ]}
        />
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold">Matched factors</h3>
            <ul className="mt-3 grid gap-2">
              {model.evidence.matchedFactors.map((factor) => (
                <li className="text-sm" key={factor}>
                  • {factor}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold">Risk factors</h3>
            <ul className="mt-3 grid gap-3">
              {model.evidence.riskFactors.map((factor) => (
                <li className="border-l-2 border-border pl-3 text-sm" key={factor.id}>
                  <strong>
                    {factor.label} ({factor.delta >= 0 ? "+" : ""}
                    {factor.delta})
                  </strong>
                  <span className="mt-1 block text-muted-foreground">
                    {factor.reason} · {factor.evidence}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {model.evidence.entityIds.length ? (
          <p className="mt-5 text-xs text-muted-foreground">
            Bound entities: {model.evidence.entityIds.map((entity) => `${entity.kind}:${entity.id}`).join(" · ")}
          </p>
        ) : null}
      </AlertDetailSection>
      <AlertDetailSection eyebrow="6 · Typed mappings" id="attack-mapping" title="ATT&CK mapping">
        {model.evidence.attackMappings.length ? (
          <DataTable
            ariaLabel="Typed ATT&CK mappings"
            columns={[
              { key: "technique", header: "Technique", cell: (row) => `${row.techniqueId} · ${row.techniqueName}` },
              { key: "tactic", header: "Tactic", cell: (row) => `${row.tacticId} · ${row.tacticName}` },
              { key: "confidence", header: "Confidence", cell: (row) => `${row.confidence}%` },
              { key: "basis", header: "Evidence basis", cell: (row) => row.evidenceBasis },
            ]}
            density="compact"
            getRowKey={(row) => `${row.techniqueId}-${row.tacticId}`}
            rows={model.evidence.attackMappings}
            showFieldbar={false}
          />
        ) : (
          <DataState
            compact
            state="not-collected"
            title="No typed ATT&CK mappings"
            description="The verified evidence record did not claim an ATT&CK mapping."
          />
        )}
        <Button asChild className="mt-4" size="sm" variant="outline">
          <Link href="/soc">
            <ExternalLink />
            Detection engineering · {model.evidence.ruleId} / {model.evidence.ruleVersion}
          </Link>
        </Button>
      </AlertDetailSection>
    </>
  );
}

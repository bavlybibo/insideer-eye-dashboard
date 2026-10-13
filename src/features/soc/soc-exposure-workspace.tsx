import { Route, ShieldAlert, Waypoints } from "lucide-react";
import Link from "next/link";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { ExposureRemediationPanel } from "@/features/soc/exposure-remediation-panel";
import type { ExposureRemediationWorkspace } from "@/types/exposure-remediation";
import type { SocEntityGraph } from "@/types/soc";

export function SocExposureWorkspace({
  entityGraph,
  remediation,
  canManage,
  canApprove,
}: {
  entityGraph: SocEntityGraph;
  remediation: ExposureRemediationWorkspace;
  canManage: boolean;
  canApprove: boolean;
}) {
  const highest = remediation.backlog[0];
  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">SOC · Exposure → Remediation</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Exposure → Remediation</h1>
            <StatusLabel tone="info">Evidence-bound</StatusLabel>
          </div>
          <p>
            Prioritize current applicability with exploitation evidence, EPSS likelihood, business criticality,
            reachability and controls—then prove remediation with fresh endpoint evidence.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span>
            <b>{remediation.summary.prioritizedCves}</b> CVEs
          </span>
          <span>
            <b>{remediation.summary.affectedEndpoints}</b> endpoints
          </span>
          <span>
            <b>{remediation.summary.verifiedObjectives}</b> verified
          </span>
        </div>
      </header>

      <TruthBar
        label="Exposure planning truth"
        items={[
          {
            label: "Applicability",
            value: `${remediation.summary.affectedEndpoints} endpoints`,
            state: remediation.summary.affectedEndpoints ? "verified" : "unavailable",
          },
          {
            label: "KEV signal",
            value: remediation.signalHealth.cisaKev.replaceAll("_", " "),
            state: remediation.signalHealth.cisaKev === "available" ? "verified" : "warning",
          },
          {
            label: "EPSS signal",
            value: remediation.signalHealth.epss.replaceAll("_", " "),
            state: remediation.signalHealth.epss === "available" ? "verified" : "warning",
          },
          {
            label: "Execution provider",
            value: remediation.provider.executionAvailable ? "Available" : "Unavailable",
            state: remediation.provider.executionAvailable ? "verified" : "unavailable",
          },
          {
            label: "Verification",
            value: `${remediation.summary.verifiedObjectives} objectives`,
            state: remediation.summary.verifiedObjectives ? "verified" : "info",
          },
          { label: "Generated", value: new Date(remediation.generatedAt).toLocaleString(), state: "info" },
        ]}
      />

      <DecisionStrip
        label="Remediation decision"
        title={
          highest
            ? `${highest.cveId} is the highest represented priority at ${highest.priority.score}/100`
            : "No current exposure backlog is represented"
        }
        description={
          highest
            ? `${highest.affectedEndpointCount} applicable endpoint(s) · ${highest.actionability.replaceAll("_", " ")} · ${highest.priority.uncertainty.length} explicit uncertainty item(s).`
            : "No applicability evidence is available in this scope; this is not proof of zero exposure."
        }
        tone={highest ? (highest.priority.score >= 85 ? "danger" : "warning") : "unavailable"}
      />

      <ExposureRemediationPanel workspace={remediation} canManage={canManage} canApprove={canApprove} />

      <section className="entity-exposure-priority-panel mt-4">
        <div className="soc-focused-panel-title">
          <span>
            <Waypoints /> Evidence & attack-path context
          </span>
          <Link className="entity-graph-open-link" href="/soc/entity-graph">
            Open entity graph
          </Link>
        </div>
        <div className="entity-exposure-summary-grid">
          <div>
            <span>Critical assets</span>
            <strong>{entityGraph.summary.explicitCriticalAssets}</strong>
            <small>Explicit Tier 0 / Tier 1 only</small>
          </div>
          <div>
            <span>Observed chains</span>
            <strong>{entityGraph.summary.observedAttackPaths}</strong>
            <small>Observed relationships</small>
          </div>
          <div>
            <span>Exposure candidates</span>
            <strong>{entityGraph.summary.exposureCandidates}</strong>
            <small>Not exploitation claims</small>
          </div>
        </div>
        {entityGraph.attackPaths.length ? (
          <div className="entity-exposure-path-list">
            {entityGraph.attackPaths.slice(0, 6).map((path) => (
              <div key={path.id}>
                <Route />
                <span>
                  <strong>
                    {path.kind === "observed_chain" ? "Observed chain" : "Exposure candidate"} · score {path.score}
                  </strong>
                  <small>{path.summary}</small>
                </span>
                <StatusLabel tone={path.kind === "observed_chain" ? "danger" : "warning"}>
                  {path.confidence}%
                </StatusLabel>
              </div>
            ))}
          </div>
        ) : (
          <DataState
            state={entityGraph.nodes.length ? "observed-zero" : "no-data-window"}
            title="No bounded attack path"
            description={
              entityGraph.nodes.length
                ? "Entity evidence exists, but no path satisfies the selected evidence and explicit criticality boundary."
                : "No relationship evidence is available in the selected window; this is not proof of zero exposure."
            }
            provenance="Entity & Exposure Graph"
          />
        )}
      </section>

      <div className="mt-4 rounded-xl border border-border/65 bg-card/40 p-4 text-sm text-muted-foreground">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-primary" />
          <p>
            <b className="text-foreground">Truth boundary:</b> applicability ≠ exploitation, EPSS ≠ risk, patch
            available ≠ installed, provider receipt ≠ verified remediation. Verification requires fresh exposure
            evidence after remediation.
          </p>
        </div>
      </div>
    </PageContainer>
  );
}

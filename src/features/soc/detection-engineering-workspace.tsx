import { AlertTriangle, ShieldCheck, Target } from "lucide-react";

import { DecisionStrip, TruthBar } from "@/components/experience/security-truth";
import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DetectionEngineeringClient } from "@/features/soc/detection-engineering-client";
import type { getHuntingSchema } from "@/services/agent-hunting.service";
import type { DetectionEngineeringOverview } from "@/types/detection-engineering";

export function DetectionEngineeringWorkspace({
  data,
  schema,
  canManageHunts,
  canManageDetections,
}: {
  data: DetectionEngineeringOverview;
  schema: ReturnType<typeof getHuntingSchema>;
  canManageHunts: boolean;
  canManageDetections: boolean;
}) {
  const latestEfficacy = data.efficacyRuns[0];
  const healthy = data.rules.filter((rule) => rule.health === "healthy").length;
  const validationReady = data.rules.filter(
    (rule) => rule.lastValidatedVersion === rule.currentVersion && rule.lastBacktestVersion === rule.currentVersion,
  ).length;
  const failing = data.rules.filter((rule) => rule.health === "query_failing" || rule.health === "excessive_volume");
  return (
    <PageContainer className="detection-lab pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">SOC · Detection Engineering</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Detection Lab</h1>
            <StatusLabel tone="success">Bounded · evidence driven</StatusLabel>
          </div>
          <p>
            Understand rule identity, lifecycle, run behavior, measured efficacy, known gaps, and production gates
            without leaving the selected rule context.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span>
            <b>{data.summary.savedHunts}</b> saved hunts
          </span>
          <span>
            <b>{data.summary.rules}</b> rules
          </span>
          <span>
            <b>{data.summary.enabled}</b> enabled
          </span>
          <span>
            <b>{data.summary.unhealthy}</b> needs review
          </span>
        </div>
      </header>

      <TruthBar
        label="Detection engineering truth"
        items={[
          {
            label: "Rule health",
            value: `${healthy}/${data.rules.length} healthy`,
            state: !data.rules.length ? "unavailable" : data.summary.unhealthy ? "warning" : "verified",
          },
          {
            label: "Production gates",
            value: `${validationReady} current versions`,
            state: validationReady ? "info" : "warning",
          },
          {
            label: "Recent runs",
            value: `${data.recentRuns.length} retained`,
            state: data.recentRuns.length ? "verified" : "unavailable",
          },
          {
            label: "Efficacy mode",
            value: latestEfficacy?.evidenceMode.replaceAll("_", " ") ?? "Unavailable",
            state:
              latestEfficacy?.evidenceMode === "live_atomic"
                ? "verified"
                : latestEfficacy
                  ? "simulated"
                  : "unavailable",
          },
          {
            label: "Measured coverage",
            value: latestEfficacy ? `${latestEfficacy.techniqueCoveragePercent.toFixed(1)}%` : "Not measured",
            state: latestEfficacy ? (latestEfficacy.knownGaps.length ? "warning" : "verified") : "unavailable",
          },
          { label: "Generated", value: new Date(data.generatedAt).toLocaleString(), state: "info" },
        ]}
      />

      <DecisionStrip
        label="Engineering decision"
        title={
          failing.length
            ? `${failing.length} rules need intervention before production use`
            : data.rules.length
              ? "No query-failing or excessive-volume rule is represented"
              : "No detection rules are represented"
        }
        description={
          failing.length
            ? failing.map((rule) => `${rule.name}: ${rule.health.replaceAll("_", " ")}`).join(" · ")
            : "Validation, backtest, version alignment, noise controls, and measured efficacy remain separate gates."
        }
        tone={failing.length ? "warning" : data.rules.length ? "verified" : "info"}
      />

      <section className="detection-lab-priority-strip" aria-label="Detection engineering priorities">
        <span>
          <ShieldCheck /> {healthy}/{data.rules.length} rules healthy
        </span>
        <span>
          <Target /> {validationReady} current versions have validation and backtest proof
        </span>
        <span>
          <AlertTriangle /> {failing.length} critical blockers
        </span>
      </section>

      <DetectionEngineeringClient
        canManageDetections={canManageDetections}
        canManageHunts={canManageHunts}
        initialData={data}
        schema={schema}
      />
    </PageContainer>
  );
}

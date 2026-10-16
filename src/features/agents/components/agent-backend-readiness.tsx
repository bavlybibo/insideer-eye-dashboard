import {
  CheckCircle2,
  CircleDashed,
  Database,
  KeyRound,
  Network,
  RadioTower,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import { PageSurface, Panel } from "@/components/experience/surfaces";
import { TextMetadata, TextSecondary, TextTechnical } from "@/components/experience/typography";
import { StatusLabel } from "@/components/ui/badge";
import { AgentSectionHeading, AgentTruthRibbon } from "@/features/agents/components/agent-experience-primitives";
import type { AgentBackendReadiness, BackendReadinessStatus } from "@/types/agent-management";

const tone: Record<BackendReadinessStatus, "success" | "warning" | "danger" | "info"> = {
  ready: "success",
  partial: "warning",
  blocked: "danger",
  external_dependency: "info",
};

const icon: Record<BackendReadinessStatus, typeof CheckCircle2> = {
  ready: CheckCircle2,
  partial: TriangleAlert,
  blocked: TriangleAlert,
  external_dependency: CircleDashed,
};

const areaIcon = (area: string) => {
  const normalized = area.toLowerCase();
  if (normalized.includes("auth")) return KeyRound;
  if (normalized.includes("database") || normalized.includes("postgres")) return Database;
  if (normalized.includes("heartbeat") || normalized.includes("telemetry")) return RadioTower;
  if (normalized.includes("policy") || normalized.includes("command")) return ShieldCheck;
  return Network;
};

export function AgentBackendReadinessPanel({ readiness }: { readiness: AgentBackendReadiness }) {
  const readyCount = readiness.items.filter((item) => item.status === "ready").length;
  const externalCount = readiness.items.filter((item) => item.status === "external_dependency").length;
  const blockedCount = readiness.items.filter((item) => item.status === "blocked").length;

  return (
    <div className="agent-readiness-workspace space-y-4">
      <PageSurface className="agent-readiness-hero flex flex-col gap-5 p-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusLabel tone={tone[readiness.overall]}>{readiness.overall.replaceAll("_", " ")}</StatusLabel>
            <span>{readiness.contractVersion}</span>
          </div>
          <h2>Backend Core is integration-ready; external trust infrastructure remains explicit.</h2>
          <TextSecondary>
            Management APIs, Agent authentication, enrollment, heartbeats, telemetry, policy and safe commands are assessed separately from the Rust executable, mTLS, signing and artifact distribution.
          </TextSecondary>
          <div className="agent-readiness-totals mt-5 flex flex-wrap gap-3">
            <div data-tone="success"><strong>{readyCount}</strong><span>Ready</span></div>
            <div data-tone="info"><strong>{externalCount}</strong><span>External dependencies</span></div>
            <div data-tone="danger"><strong>{blockedCount}</strong><span>Blocked</span></div>
          </div>
        </div>
        <AgentTruthRibbon
          truthState={readiness.providerMode === "demo" ? "simulated" : readiness.externalAgentServiceConnected ? "provider_observed" : "partial"}
          providerMode={readiness.providerMode}
          freshness={readiness.generatedAt}
        />
      </PageSurface>

      <div className="agent-readiness-layout grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,.34fr)]">
        <PageSurface>
          <div className="p-5 sm:p-6">
            <AgentSectionHeading
              eyebrow="Integration map"
              title="Ownership and readiness matrix"
              description="Each row states what is ready, who owns the remaining work, and which production dependency is still required."
            />
          </div>
          <div className="agent-readiness-matrix ie-divided-list ie-divider-top">
            {readiness.items.map((item) => {
              const StateIcon = icon[item.status];
              const AreaIcon = areaIcon(item.area);
              return (
                <article key={item.id} className="agent-readiness-row grid items-start gap-4 p-5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(15rem,.42fr)]" data-status={item.status}>
                  <span className="agent-readiness-area-icon grid size-9 place-items-center rounded-xl bg-muted/60 text-muted-foreground [&_svg]:size-4"><AreaIcon /></span>
                  <div className="agent-readiness-row-main min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3>{item.area}</h3>
                      <StatusLabel tone={tone[item.status]}><StateIcon /> {item.status.replaceAll("_", " ")}</StatusLabel>
                      <span>{item.owner.replaceAll("_", " ")}</span>
                    </div>
                    <TextSecondary>{item.currentState}</TextSecondary>
                    <div className="agent-readiness-contracts mt-3 flex flex-wrap gap-x-5 gap-y-2">
                      <span><small>Contract</small><strong>{item.contract}</strong></span>
                      <span><small>Authentication</small><strong>{item.authentication}</strong></span>
                      {item.endpoint ? <span><small>Endpoint</small><TextTechnical>{item.endpoint}</TextTechnical></span> : null}
                    </div>
                  </div>
                  <div className="agent-readiness-requirements">
                    <p>Required before production</p>
                    <ul>{item.requiredBeforeProduction.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
                  </div>
                </article>
              );
            })}
          </div>
        </PageSurface>

        <aside className="space-y-4">
          <Panel className="agent-readiness-side-panel p-5" data-tone="danger">
            <AgentSectionHeading eyebrow="Risk" title="Production blockers" action={<StatusLabel tone="danger">{readiness.blockers.length}</StatusLabel>} />
            <div className="agent-readiness-blockers mt-4 grid gap-2">
              {readiness.blockers.length ? readiness.blockers.map((blocker) => <div key={blocker}><TriangleAlert /><p>{blocker}</p></div>) : <div><CheckCircle2 /><p>No Backend Core blocker is currently reported.</p></div>}
            </div>
          </Panel>
          <Panel className="agent-readiness-side-panel p-5" data-tone="info">
            <AgentSectionHeading eyebrow="Handoff" title="External team sequence" action={<span className="ie-inline-meta">Next</span>} />
            <ol className="agent-readiness-next-steps mt-4 grid gap-3">
              {readiness.nextIntegrationSteps.map((step, index) => <li key={step}><span>{index + 1}</span><p>{step}</p></li>)}
            </ol>
            <div className="agent-browser-boundary mt-4 flex items-center gap-3 ie-divider-top pt-4"><ShieldCheck /><div><strong>Browser boundary preserved</strong><TextMetadata>Browser-to-Agent communication remains prohibited.</TextMetadata></div></div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

import { Activity, Boxes, Radar, ShieldAlert, Siren } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { SocFleetPanel } from "@/features/soc/soc-fleet-panel";
import { SocQueuePanel } from "@/features/soc/soc-queue-panel";
import { SocGovernanceActions } from "@/features/soc/soc-governance-actions";
import { SocGovernancePanel } from "@/features/soc/soc-governance-panel";
import { SocResponseLauncher } from "@/features/soc/soc-response-launcher";
import { SocRealtimeIndicator } from "@/features/soc/soc-realtime-indicator";
import type { getSocOverview } from "@/services/soc/overview.service";

type Overview = Awaited<ReturnType<typeof getSocOverview>>;
type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

export function SocOperationsWorkspace({
  data,
  canFleetRespond,
  canManageHunts,
  canSyncExposure,
}: {
  data: Overview;
  canFleetRespond: boolean;
  canManageHunts: boolean;
  canSyncExposure: boolean;
}) {
  const metrics: Array<{
    label: string;
    value: number;
    detail: string;
    icon: typeof Boxes;
    tone: StatusTone;
  }> = [
    { label: "Fleet", value: data.fleet.total, detail: `${data.fleet.online} healthy · ${data.fleet.offline} offline`, icon: Boxes, tone: !data.fleet.total ? "neutral" : data.fleet.offline ? "warning" : "success" },
    { label: "Detections", value: data.detections.summary.open, detail: `${data.detections.summary.critical} critical`, icon: Radar, tone: data.detections.summary.critical ? "danger" : "warning" },
    { label: "Incidents", value: data.incidents.summary.open, detail: `${data.incidents.summary.investigating} investigating`, icon: Siren, tone: data.incidents.summary.critical ? "danger" : "info" },
    { label: "Exposure", value: data.fleet.criticalExposure, detail: "Critical provider findings", icon: ShieldAlert, tone: data.fleet.criticalExposure ? "danger" : "success" },
  ];

  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">SOC · Operational workbench</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>SOC Operations</h1>
            <SocRealtimeIndicator />
          </div>
          <p>Fleet security context, triage and governed response without leaving the current operational workspace.</p>
        </div>
        <div className="soc-header-kpis">
          {metrics.map(({ label, value, detail, icon: Icon, tone }) => (
            <span key={label} title={detail}>
              <Icon className="size-3.5" />
              <b>{value}</b> {label}
              <StatusLabel tone={tone}>{detail}</StatusLabel>
            </span>
          ))}
        </div>
      </header>

      <div className="soc-operations-grid">
        <main className="space-y-4">
          <SocFleetPanel fleet={data.fleet} />
          <SocQueuePanel detections={data.detections} incidents={data.incidents} />
        </main>
        <aside className="space-y-4">
          <SocResponseLauncher agents={data.fleet.rows} campaigns={data.campaigns} canManage={canFleetRespond} />
          <SocGovernanceActions agents={data.fleet.rows} canManageHunts={canManageHunts} canSyncExposure={canSyncExposure} />
          <details className="analyst-disclosure"><summary>Governance & execution history</summary><div><SocGovernancePanel rollouts={data.rollouts} savedHunts={data.savedHunts} huntRuns={data.huntRuns} audit={data.audit} canManageHunts={canManageHunts} canSyncExposure={canSyncExposure} /></div></details>
        </aside>
      </div>

      <p className="sr-only" aria-live="polite">SOC data observed {new Date(data.generatedAt).toLocaleString()}.</p>
    </PageContainer>
  );
}

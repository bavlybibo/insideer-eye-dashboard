import Link from "next/link";
import { Database, ExternalLink, FileClock, ShieldCheck, Telescope } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import type { getSocAuditCenter } from "@/services/soc/audit.service";
import type { PolicyRolloutRecord, SavedHunt } from "@/types/soc";
import type { listHuntingRuns } from "@/services/agent-hunting.service";

type Audit = Awaited<ReturnType<typeof getSocAuditCenter>>;
type HuntRuns = Awaited<ReturnType<typeof listHuntingRuns>>;

export function SocGovernancePanel({
  rollouts,
  savedHunts,
  huntRuns,
  audit,
  canManageHunts,
  canSyncExposure,
}: {
  rollouts: PolicyRolloutRecord[];
  savedHunts: SavedHunt[];
  huntRuns: HuntRuns;
  audit: Audit;
  canManageHunts: boolean;
  canSyncExposure: boolean;
}) {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
        <div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Policy versions + rollout</p><h2 className="mt-1 text-sm font-semibold">Change delivery</h2></div><ShieldCheck className="size-4 text-primary" /></div>
        <div className="mt-3 space-y-2">
          {rollouts.slice(0, 5).map((rollout) => (
            <div className="rounded-xl border border-border/55 bg-background/25 p-3" key={rollout.id}>
              <div className="flex items-center justify-between gap-2"><strong className="text-xs">{rollout.policyId} v{rollout.version}</strong><StatusLabel tone={rollout.state === "completed" ? "success" : rollout.failedCount ? "warning" : "info"}>{rollout.state}</StatusLabel></div>
              <p className="mt-2 text-xs text-muted-foreground">{rollout.strategy} · {rollout.acknowledgedCount}/{rollout.targetCount} acknowledged · {rollout.failedCount} failed</p>
            </div>
          ))}
          {!rollouts.length ? <p className="text-xs text-muted-foreground">The next policy publish will create version and rollout history automatically.</p> : null}
        </div>
        <Link className="mt-3 inline-flex items-center gap-1 text-xs text-primary" href="/policies">Policy Center <ExternalLink className="size-3" /></Link>
      </section>

      <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
        <div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Hunting storage + RBAC</p><h2 className="mt-1 text-sm font-semibold">Saved hunts and run history</h2></div><Telescope className="size-4 text-primary" /></div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-border/55 bg-background/25 p-3"><span className="text-xs text-muted-foreground">Saved</span><strong className="mt-1 block text-xl">{savedHunts.length}</strong></div>
          <div className="rounded-xl border border-border/55 bg-background/25 p-3"><span className="text-xs text-muted-foreground">Recent runs</span><strong className="mt-1 block text-xl">{huntRuns.length}</strong></div>
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">Queries remain bounded and read-only; durable saved-query/run records and indexed evidence support repeatable investigation.</p>
        <StatusLabel className="mt-3" tone={canManageHunts ? "success" : "warning"}>{canManageHunts ? "Save/manage enabled" : "View only"}</StatusLabel>
      </section>

      <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
        <div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Exposure provider</p><h2 className="mt-1 text-sm font-semibold">NVD + CISA KEV enrichment</h2></div><Database className="size-4 text-primary" /></div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">Only explicit CPE values from inventory are queried. Missing CPE stays unsupported; the provider does not infer vulnerabilities from product names.</p>
        <StatusLabel className="mt-3" tone={canSyncExposure ? "success" : "info"}>{canSyncExposure ? "Manual sync authorized" : "Provider view"}</StatusLabel>
      </section>

      <section className="rounded-2xl border border-border/70 bg-card/58 p-5">
        <div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">Audit Center</p><h2 className="mt-1 text-sm font-semibold">Operator accountability</h2></div><FileClock className="size-4 text-primary" /></div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center"><div><strong className="block text-lg">{audit.summary.success}</strong><span className="text-xs text-muted-foreground">Success</span></div><div><strong className="block text-lg">{audit.summary.pending}</strong><span className="text-xs text-muted-foreground">Pending</span></div><div><strong className="block text-lg">{audit.summary.failure}</strong><span className="text-xs text-muted-foreground">Failure</span></div></div>
        <Link className="mt-3 inline-flex items-center gap-1 text-xs text-primary" href="/audit">Open Audit Center <ExternalLink className="size-3" /></Link>
      </section>
    </div>
  );
}

import { AlertTriangle, CheckCircle2, Layers3, PackageCheck, RefreshCw, ShieldCheck, TestTube2 } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { EndpointRemediationClient } from "@/features/remediation/endpoint-remediation-client";
import type { RemediationWorkspace } from "@/types/remediation";

export function EndpointRemediationWorkspace({
  data,
  canManage,
  canApprove,
}: {
  data: RemediationWorkspace;
  canManage: boolean;
  canApprove: boolean;
}) {
  const providerTone = data.provider.executionAvailable ? "success" : "warning";
  return (
    <PageContainer className="pb-14">
      <header className="soc-compact-header">
        <div>
          <p className="soc-compact-eyebrow">Operations · Endpoint Remediation</p>
          <div className="flex flex-wrap items-center gap-3">
            <h1>Patch & Remediation</h1>
            <StatusLabel tone={providerTone}>{data.provider.executionAvailable ? "Execution adapter ready" : "Inventory only"}</StatusLabel>
          </div>
          <p>
            Evidence-driven patch lifecycle from exact inventory applicability through staged deployment, reboot/retry handling and post-install verification. Approval and provider execution remain separate trust boundaries.
          </p>
        </div>
        <div className="soc-header-kpis">
          <span><b>{data.summary.catalogAvailable}</b> available patches</span>
          <span><b>{data.summary.affectedEndpoints}</b> affected endpoints</span>
          <span><b>{data.summary.activeCampaigns}</b> active campaigns</span>
          <span><b>{data.summary.failedTargets}</b> failed targets</span>
        </div>
      </header>

      {!data.provider.executionAvailable ? (
        <DataState
          compact
          state="not-configured"
          title="Execution provider is not configured"
          description={data.provider.detail}
        />
      ) : null}

      <section className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: TestTube2, title: "Canary", detail: "1% cumulative · lowest-risk proving cohort" },
          { icon: Layers3, title: "Pilot", detail: "10% cumulative · verify before broader rollout" },
          { icon: RefreshCw, title: "Broad", detail: "50% cumulative · controlled expansion" },
          { icon: ShieldCheck, title: "Production", detail: "100% cumulative · Tier 0/1 held here by default" },
        ].map(({ icon: Icon, title, detail }) => (
          <article className="rounded-xl border border-border/70 bg-card/45 p-4" key={title}>
            <Icon className="size-4 text-muted-foreground" />
            <p className="mt-3 text-xs text-muted-foreground">{title} ring</p>
            <strong className="mt-1 block text-sm">{detail}</strong>
          </article>
        ))}
      </section>

      <section className="mt-4 rounded-2xl border border-border/70 bg-card/45 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Remediation lifecycle</p>
            <h2 className="mt-1 text-sm font-semibold">Availability is not installation; installation is not remediation until verified.</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusLabel tone="info"><PackageCheck /> Trusted metadata</StatusLabel>
            <StatusLabel tone="warning"><AlertTriangle /> Approval gated</StatusLabel>
            <StatusLabel tone="success"><CheckCircle2 /> Evidence verified</StatusLabel>
          </div>
        </div>
        <div className="mt-4 grid gap-2 text-xs lg:grid-cols-7">
          {[
            "Patch available",
            "Applicability + risk",
            "Canary / pilot",
            "Approval",
            "Deployment + reboot",
            "Verify installed",
            "Document / exception",
          ].map((step, index) => (
            <div className="rounded-xl border border-border/60 bg-background/25 p-3" key={step}>
              <span className="text-xs font-semibold text-primary">0{index + 1}</span>
              <strong className="mt-1 block leading-5">{step}</strong>
            </div>
          ))}
        </div>
      </section>

      <EndpointRemediationClient canApprove={canApprove} canManage={canManage} initialData={data} />
    </PageContainer>
  );
}

"use client";

import Link from "next/link";
import { ExternalLink, HardDrive } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import { DataTable } from "@/components/ui/data-table";
import type { SocFleetSummary } from "@/types/soc";

function statusTone(status: string) {
  if (status === "healthy") return "success" as const;
  if (status === "offline") return "danger" as const;
  return "warning" as const;
}

export function SocFleetPanel({ fleet }: { fleet: SocFleetSummary }) {
  const rows = fleet.rows.slice(0, 30);
  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/58">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Fleet inventory</p><h2 className="mt-1 text-sm font-semibold">Endpoint security posture</h2></div>
        <Link className="inline-flex items-center gap-1 text-xs font-medium text-primary" href="/devices">Full inventory <ExternalLink className="size-3" /></Link>
      </div>
      <DataTable<(typeof rows)[number]>
        ariaLabel="Endpoint security posture"
        columns={[
          { key: "endpoint", header: "Endpoint", cell: (row) => <div className="flex items-center gap-2"><HardDrive className="size-3.5 text-primary" /><div><strong className="block">{row.hostname}</strong><span className="text-xs text-muted-foreground">{row.version} · {row.os}</span></div></div> },
          { key: "status", header: "Status", cell: (row) => <StatusLabel tone={statusTone(row.status)}>{row.status}</StatusLabel> },
          { key: "health", header: "Health", cell: (row) => <>{row.healthScore}<span className="ml-1 text-muted-foreground">/100</span></> },
          { key: "detection", header: "Detection", cell: (row) => <><span className={row.criticalDetections ? "font-semibold text-danger" : ""}>{row.openDetections}</span><span className="ml-1 text-muted-foreground">open</span></> },
          { key: "exposure", header: "Exposure", cell: (row) => <><span className={row.criticalExposure ? "font-semibold text-danger" : ""}>{row.exposureFindings}</span><span className="ml-1 text-muted-foreground">findings</span></> },
          { key: "policy", header: "Policy", cell: (row) => <StatusLabel tone={row.policyState === "acknowledged" ? "success" : "warning"}>v{row.policyVersion} · {row.policyState}</StatusLabel> },
          { key: "queue", header: "Queue", cell: (row) => row.queueDepth },
          { key: "commands", header: "Commands", cell: (row) => row.pendingCommands },
        ]}
        density="compact"
        emptyState={<DataState compact state="not-collected" title="No managed endpoints" description="No managed Agent is visible in this environment, so fleet posture cannot be observed." />}
        getRowKey={(row) => row.agentId}
        rows={rows}
        showFieldbar={false}
      />
    </section>
  );
}

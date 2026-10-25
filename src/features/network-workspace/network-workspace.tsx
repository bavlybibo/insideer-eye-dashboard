"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { workspaceRecordsPage, sourceLabels, kindLabels } from "@/lib/network-workspace/query";
import { ObservationDetail } from "@/features/network-workspace/observation-detail";
import { ObservationLedger } from "@/features/network-workspace/observation-ledger";
import { NetworkProviderState } from "@/features/network-workspace/provider-state";
import type { NetworkWorkspaceReadModel, NetworkWorkspaceRecord, WorkspaceRecordKind } from "@/types/network-workspace-read";
import type { NetworkSourceClass } from "@/types/network-sensor";

export type NetworkWorkspaceView = "overview" | "connections" | "domains" | "events" | "assets" | "investigations" | "sensors";
const views: [NetworkWorkspaceView, string][] = [["overview", "Overview"], ["connections", "Connections"], ["domains", "Destinations & DNS"], ["events", "Events"], ["assets", "Assets"], ["sensors", "Sensors"], ["investigations", "Investigations"]];
const viewKind: Record<NetworkWorkspaceView, WorkspaceRecordKind | "ALL"> = { overview: "ALL", connections: "flow", domains: "dns", events: "ALL", assets: "asset", sensors: "sensor_health", investigations: "detection" };
export function NetworkWorkspace({ model, view = "overview", endpointContext, endpointMetrics, legacyAvailable = false }: {
  model: NetworkWorkspaceReadModel; view?: NetworkWorkspaceView; endpointContext?: ReactNode;
  endpointMetrics?: { connections: number; listeners: number; publicDestinations: number; unapproved: number; elevated: number };
  legacyAvailable?: boolean;
}) {
  const [source, setSource] = useState<NetworkSourceClass | "ALL">("ALL");
  const [kind, setKind] = useState<WorkspaceRecordKind | "ALL">(viewKind[view]);
  const [search, setSearch] = useState(""); const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<NetworkWorkspaceRecord | null>(null);
  const result = useMemo(() => workspaceRecordsPage(model.records, { source, kind, search, page, pageSize: 25 }), [model.records, source, kind, search, page]);
  const availableKinds = useMemo(() => [...new Set(model.records.map((row) => row.kind))], [model.records]);
  const noNetwork = !model.records.some((row) => row.sourceClass !== "AGENT_DERIVED");
  const showLegacy = source === "ALL" && kind === viewKind[view] && !search && legacyAvailable;
  const metrics = noNetwork && endpointMetrics ? [["Connections", endpointMetrics.connections], ["Listeners", endpointMetrics.listeners], ["Public", endpointMetrics.publicDestinations], ["Review", endpointMetrics.unapproved + endpointMetrics.elevated]]
    : [["Endpoint sockets", model.records.filter((row) => row.sourceClass === "AGENT_DERIVED").length], ["Passive flows", model.records.filter((row) => row.kind === "flow").length], ["Observed assets", model.records.filter((row) => row.kind === "asset").length], ["Read-only detections", model.records.filter((row) => row.kind === "detection").length]];
  const ledger = <ObservationLedger {...result} onPage={setPage} onSelect={setSelected} hasSourceData={model.records.length > 0} />;
  return <div className="network-workspace min-w-0 p-3 md:p-5 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-primary [&_:focus-visible]:outline-offset-2">
    <header className="flex flex-col justify-between gap-5 rounded-2xl border border-border bg-card p-5 xl:flex-row xl:items-center sm:p-7"><div><p className="text-xs uppercase tracking-widest text-primary">Observe · Network</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Network</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">Endpoint socket context and independent network metadata, with every observation kept in its source.</p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground"><span>Metadata only</span><span>No payload inspection or TLS decryption</span>
        {model.records.some((row) => row.truthState === "simulated") ? <strong className="font-medium text-warning">Simulated observations present</strong> : null}</div></div>
      <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4 xl:min-w-96">{metrics.map(([label, value]) => <div className="border-l border-border p-3" key={label}><span className="block text-xs text-muted-foreground">{label}</span><strong className="mt-2 block text-2xl">{value}</strong></div>)}</div>
    </header>
    <nav className="flex flex-wrap gap-1 border-b border-border py-4 text-xs" aria-label="Network views">{views.map(([id, label]) => <Link className="rounded-lg px-3 py-2 text-muted-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary" key={id} prefetch={false} aria-current={id === view ? "page" : undefined} href={id === "overview" ? "/network" : `/network/${id}`}>{label}</Link>)}</nav>
    <NetworkProviderState model={model} />
    <div className="flex flex-wrap gap-3 py-4 [&_label]:grid [&_label]:min-w-0 [&_label]:gap-2 [&_label]:text-xs [&_label]:text-muted-foreground [&_select]:min-h-10 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-border [&_select]:bg-card [&_select]:px-3 [&_select]:text-foreground [&_input]:min-h-10 [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-border [&_input]:bg-card [&_input]:px-3 [&_input]:text-foreground">
      <label className="flex-1 sm:flex-none sm:min-w-40">Source<select aria-label="Source" value={source} onChange={(event) => { setSource(event.target.value as typeof source); setPage(1); }}><option value="ALL">All sources</option>
        {Object.entries(sourceLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="flex-1 sm:flex-none sm:min-w-44">Category<select aria-label="Category" value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setPage(1); }}><option value="ALL">All observations</option>
        {[...new Set([...availableKinds, ...(kind === "ALL" ? [] : [kind])])].map((id) => <option key={id} value={id}>{kindLabels[id]}</option>)}</select></label>
      <label className="basis-full sm:flex-1 sm:basis-56">Find observations<input type="search" maxLength={200} value={search} placeholder="Address, source or observation ID" onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
    </div>
    {showLegacy && noNetwork ? <>{endpointContext}<details className="mt-4 min-w-0"><summary className="cursor-pointer py-3 text-xs text-primary">Inspect endpoint source observations</summary>{ledger}</details></> : <>
      {ledger}{legacyAvailable && (source === "ALL" || source === "AGENT_DERIVED") ? <details className="mt-4 min-w-0"><summary className="cursor-pointer py-3 text-xs text-primary">Endpoint Agent context</summary>{endpointContext}</details> : null}
    </>}
    <p className="mt-4 text-xs leading-6 text-muted-foreground">Observations are ordered by source time, then source identity. Sensor detections are read-only. Network Sensor alert and incident promotion is disabled.</p>
    <ObservationDetail record={model.records.find((row) => row.key === selected?.key) ?? null} records={model.records} onClose={() => setSelected(null)} onSelect={setSelected} />
  </div>;
}

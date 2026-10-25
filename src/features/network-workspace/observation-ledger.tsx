"use client";

import { sourceLabels, kindLabels } from "@/lib/network-workspace/query";
import type { NetworkWorkspaceRecord } from "@/types/network-workspace-read";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";

export function ObservationLedger({ rows, page, pages, total, onPage, onSelect, hasSourceData }: {
  rows: NetworkWorkspaceRecord[]; page: number; pages: number; total: number;
  onPage: (page: number) => void; onSelect: (row: NetworkWorkspaceRecord) => void;
  hasSourceData: boolean;
}) {
  return <section className="network-observation-ledger min-w-0 overflow-hidden rounded-2xl border border-border bg-card" aria-label="Source observation ledger">
    <header className="flex flex-wrap items-center justify-between gap-4 p-5 text-xs text-muted-foreground"><div><h2 className="text-sm font-semibold text-foreground">Observation ledger</h2><p className="mt-1 leading-6">Independent source records stay separate, even when address and time overlap.</p></div>
      <span role="status">{total} matching observations</span></header>
    <DataTable rows={rows} getRowKey={(row) => row.key} ariaLabel="Network observation table" density="compact" showFieldbar={false}
      className="[&_td]:align-top [&_dd]:break-words [&_small]:mt-1 [&_small]:block [&_small]:text-xs [&_small]:leading-5 [&_small]:text-muted-foreground"
      desktopWrapperClassName="relative max-w-full"
      columns={[
        { key: "observation", header: "Observation", className: "max-w-sm whitespace-normal break-words", cell: (row) => <><strong className="font-medium">{row.title}</strong><small>{kindLabels[row.kind]} · {row.summary}</small></> },
        { key: "source", header: "Source", className: "max-w-56 break-words", cell: (row) => <div data-source-class={row.sourceClass}><span className="text-xs font-medium">{sourceLabels[row.sourceClass]}</span><small className="break-all">{row.agentId ?? row.sensorId ?? row.providerId}</small></div> },
        { key: "truth", header: "Truth / evidence", className: "max-w-64 whitespace-normal", cell: (row) => <><span>{row.truthState.replaceAll("_", " ")}</span><small>{row.freshness.toLowerCase()} · {row.completeness.replaceAll("_", " ")}</small>
          {row.health ? <small>{row.health.sourceState} · provider {row.health.providerState} · {row.health.queuePressure ? "queue pressure" : "queue within reported limit"}{row.health.lossRecorded ? " · loss reported" : ""}</small> : null}
          {row.evidenceState === "UNAVAILABLE" ? <small>Evidence unavailable</small> : null}</> },
        { key: "observed", header: "Observed", cell: (row) => <time className="text-xs" dateTime={row.observedAt}>{new Date(row.observedAt).toLocaleString()}</time> },
        { key: "detail", header: "Details", cell: (row) => <Button variant="secondary" size="sm" type="button" onClick={() => onSelect(row)} aria-label={`View ${kindLabels[row.kind]} details: ${row.title}`}>View details</Button> },
      ]}
      emptyState={<DataState state={hasSourceData ? "no-results" : "unknown"} title={hasSourceData ? "No matching observations" : "No network observations available"}
        description={hasSourceData ? "Adjust the source, category or search. Other source observations remain available." : "No source observations are available for this scope. Provider availability is shown separately."} />} />
    <footer className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted-foreground"><span>Page {page} of {pages}</span><div className="flex gap-2"><Button variant="secondary" size="sm" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <Button variant="secondary" size="sm" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button></div></footer>
  </section>;
}

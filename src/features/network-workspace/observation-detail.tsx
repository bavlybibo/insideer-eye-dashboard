"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import Link from "next/link";
import { sourceLabels, kindLabels } from "@/lib/network-workspace/query";
import type { NetworkWorkspaceRecord } from "@/types/network-workspace-read";

export function ObservationDetail({ record, records, onClose, onSelect }: {
  record: NetworkWorkspaceRecord | null; records: NetworkWorkspaceRecord[];
  onClose: () => void; onSelect: (record: NetworkWorkspaceRecord) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (record && !dialog.current?.open) dialog.current?.showModal();
    if (record) closeButton.current?.focus({ preventScroll: true });
    if (!record && dialog.current?.open) dialog.current.close();
  }, [record]);
  function keepFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const candidates = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter((element) => element.getClientRects().length);
    const first = candidates[0], last = candidates.at(-1);
    if (!first || !last) { event.preventDefault(); event.currentTarget.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || !event.currentTarget.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const related = record ? records.filter((row) => record.relatedObservationKeys.includes(row.key)) : [];
  return <dialog ref={dialog}
    className="network-observation-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(52rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-card p-4 text-foreground sm:p-6 backdrop:bg-black/65 backdrop:backdrop-blur-sm [&_dl]:grid [&_dl]:grid-cols-1 [&_dl]:gap-x-5 sm:[&_dl]:grid-cols-2 [&_dl>div]:min-w-0 [&_dl>div]:border-b [&_dl>div]:border-border [&_dl>div]:py-3 [&_dt]:text-xs [&_dt]:text-muted-foreground [&_dd]:mt-1 [&_dd]:break-words [&_dd]:text-sm [&_dd]:leading-6 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-primary [&_:focus-visible]:outline-offset-2 [&_section]:mt-4 [&_h3]:mb-2 [&_h3]:text-sm [&_h3]:font-semibold"
    aria-labelledby="network-observation-title" onClose={onClose} onKeyDown={keepFocus} tabIndex={-1}>
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0"><p className="text-xs text-primary">{record ? `${sourceLabels[record.sourceClass]} · ${kindLabels[record.kind]}` : "Observation"}</p>
        <h2 className="mt-2 break-words text-xl font-semibold" id="network-observation-title">{record?.title ?? "Observation details"}</h2></div>
      <button ref={closeButton} className="min-h-9 shrink-0 rounded-lg border border-border px-3 text-xs" type="button" onClick={() => dialog.current?.close()} aria-label="Close observation details">Close</button>
    </header>
    {record ? <>
      <p className="my-4 text-sm leading-6 text-muted-foreground">{record.summary}</p>
      <dl>
        {[{ label: "Source", value: sourceLabels[record.sourceClass] }, { label: "Provider", value: record.providerId },
          { label: record.agentId ? "Agent ID" : "Sensor ID", value: record.agentId ?? record.sensorId ?? "Not associated" },
          { label: "Source observation ID", value: record.observationId }, { label: "Original observation ID", value: record.originalObservationId },
          { label: "Observed", value: record.observedAt }, { label: "Received", value: record.receivedAt ?? "Not recorded" },
          { label: "Freshness", value: record.freshness.toLowerCase() }, { label: "Source truth", value: record.truthState.replaceAll("_", " ") },
          { label: "Completeness", value: record.completeness.replaceAll("_", " ") },
          { label: "Evidence availability", value: record.evidenceState.toLowerCase().replaceAll("_", " ") }, ...record.facts].map((fact) =>
          <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value || "Not observed"}</dd></div>)}
      </dl>
      {record.health ? <section aria-label="Source health details"><h3>Source health</h3><dl>
        <div><dt>Ingest connected</dt><dd>{record.health.connected ? "Recent receipt" : "Not established"}</dd></div>
        <div><dt>Source freshness</dt><dd>{record.health.sourceFresh ? "Recent source timestamp" : "Stale or unknown"}</dd></div>
        <div><dt>Collection state</dt><dd>{record.health.sourceState}</dd></div>
        <div><dt>Provider state</dt><dd>{record.health.providerState}</dd></div>
        <div><dt>Queue pressure</dt><dd>{record.health.queuePressure ? "Pressure recorded" : "Not reported"}</dd></div>
        <div><dt>Loss / drop</dt><dd>{record.health.lossRecorded ? "Loss or parse failure recorded" : "No loss reported"}</dd></div>
        <div><dt>Capture readiness</dt><dd>{record.truthState === "simulated" ? "Simulated; no healthy production capture claim" : record.health.healthy ? "Source reports available; live capture qualification still required" : "Healthy capture not established"}</dd></div>
      </dl></section> : null}
      {record.evidenceIds.length ? <section><h3>Evidence inputs</h3><ul className="break-words text-xs leading-6 text-muted-foreground">{record.evidenceIds.map((id) => <li key={id}>{id}</li>)}</ul></section> : null}
      {related.length ? <section><h3>Related observations</h3><div className="flex flex-wrap gap-2">{related.map((row) =>
        <button className="min-h-9 rounded-lg border border-border px-3 text-left text-xs" type="button" key={row.key} onClick={() => onSelect(row)}>{kindLabels[row.kind]} · {row.title}</button>)}</div></section> : null}
      {record.pivot && record.sourceClass === "AGENT_DERIVED" ? <Link className="mt-4 inline-block text-sm text-primary" prefetch={false} href={record.pivot.href}>{record.pivot.label}</Link> : null}
      {record.sourceClass !== "AGENT_DERIVED" ? <p className="mt-4 text-xs leading-6 text-muted-foreground">Passive observations and correlations do not establish endpoint, user or process ownership. Sensor detections remain read-only; alert and incident promotion is disabled.</p> : null}
    </> : null}
  </dialog>;
}

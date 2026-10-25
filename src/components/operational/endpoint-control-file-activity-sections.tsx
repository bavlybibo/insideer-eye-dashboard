"use client";

import { FileKey2 } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { DataState } from "@/components/ui/data-state";
import type { EndpointActivitySummary } from "@/types/user-management";
import { linuxObservationLabel } from "@/lib/agents/provider-profile";
import { relativeObserved } from "./endpoint-control-model";
import {
  EndpointObservationCompactPager,
  observationMetadataString,
  useEndpointObservationPage,
} from "./endpoint-control-observation-query";

function short(value?: string) {
  if (!value) return "Unavailable";
  return value.length > 22 ? `${value.slice(0, 12)}…${value.slice(-6)}` : value;
}

export function EndpointControlFileActivitySections({
  activity,
  agentId,
}: {
  activity?: EndpointActivitySummary;
  agentId: string;
}) {
  const filesObservation = useEndpointObservationPage(agentId, "files");
  const fileOperations =
    filesObservation.data?.events.map((event) => ({
      id: event.eventId,
      operation: event.eventType,
      observationLabel: linuxObservationLabel(event),
      name: event.file?.name,
      extension: event.file?.extension,
      pathHash: event.file?.pathHash,
      sha256: event.file?.sha256,
      classification: event.file?.classification,
      sizeBytes: event.file?.sizeBytes,
      boundary: observationMetadataString(event, "boundary"),
      transferDirection: observationMetadataString(event, "transferDirection"),
      truthClass: event.behavior?.truthClass,
      operationSemantics: event.behavior?.operationSemantics,
      internetOriginMetadata: event.behavior?.originEvidence?.internetOriginMetadata,
      zoneId: event.behavior?.originEvidence?.zoneId,
      nativeFileIdHash: event.behavior?.fileIdentity?.nativeFileIdHash,
      observedAt: event.occurredAt,
    })) ??
    activity?.fileOperations ??
    [];
  const transfers = fileOperations.filter((item) => item.boundary === "removable" || item.transferDirection);
  const localFileActivity = fileOperations.filter((item) => item.boundary !== "removable" && !item.transferDirection);

  return (
    <>
      <section className="overflow-hidden rounded-lg border border-border/65 bg-background/25">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">History</p>
            <h4 className="mt-1 text-xs font-semibold">File activity and provenance</h4>
          </div>
          <div className="flex items-center gap-2">
            <FileKey2 className="size-4 text-primary" />
            <EndpointObservationCompactPager observation={filesObservation} />
          </div>
        </header>
        {filesObservation.error ? (
          <DataState compact state="error" title="File activity unavailable" description={filesObservation.error} />
        ) : null}
        {localFileActivity.length ? (
          <div className="max-h-80 divide-y divide-border/50 overflow-y-auto">
            {localFileActivity.map((item) => (
              <div
                className="grid gap-2 px-4 py-3 lg:grid-cols-[minmax(0,1.25fr)_9rem_10rem_7rem] lg:items-center"
                key={item.id}
              >
                <div className="min-w-0">
                  <strong className="block truncate text-xs">{item.name ?? item.extension ?? "File metadata"}</strong>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.observationLabel ?? item.operation.replaceAll("_", " ")} ·{" "}
                    {item.operationSemantics?.replaceAll("_", " ") ?? "semantics unavailable"}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={item.nativeFileIdHash}>
                    identity {short(item.nativeFileIdHash)} · path {short(item.pathHash)}
                  </p>
                </div>
                <StatusLabel tone={item.truthClass === "CORRELATED" ? "warning" : "info"}>
                  {item.truthClass?.replaceAll("_", " ") ?? "legacy event"}
                </StatusLabel>
                <span className="truncate text-xs text-muted-foreground">
                  {item.internetOriginMetadata
                    ? `Internet-zone metadata${item.zoneId !== undefined ? ` · zone ${item.zoneId}` : ""}`
                    : "No origin metadata observed"}
                </span>
                <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeObserved(item.observedAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <DataState
            compact
            state="observed-zero"
            title="0 local file events"
            description="No create, write, move, rename or delete observation is retained in this page."
          />
        )}
        <p className="border-t border-border/55 px-4 py-3 text-xs text-muted-foreground">
          FILE_OPEN is unavailable with the current provider. Internet-zone metadata is not presented as proof of a
          browser download or source URL.
        </p>
      </section>

      <section className="overflow-hidden rounded-lg border border-warning/20 bg-warning/[0.02]">
        <header className="flex items-center justify-between border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-warning">Provider classified</p>
            <h4 className="mt-1 text-xs font-semibold">Removable transfer observations</h4>
          </div>
          <div className="flex items-center gap-2">
            <FileKey2 className="size-4 text-warning" />
            <EndpointObservationCompactPager observation={filesObservation} />
          </div>
        </header>
        {transfers.length ? (
          <div className="max-h-72 divide-y divide-border/50 overflow-y-auto">
            {transfers.map((item) => (
              <div
                className="grid gap-2 px-4 py-3 lg:grid-cols-[minmax(0,1.2fr)_8rem_10rem_7rem] lg:items-center"
                key={item.id}
              >
                <div className="min-w-0">
                  <strong className="block truncate text-xs">{item.name ?? item.extension ?? "File metadata"}</strong>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.classification ?? "internal"} ·{" "}
                    {item.sizeBytes ? `${Math.max(1, Math.round(item.sizeBytes / 1024))} KB` : "size n/a"}
                  </p>
                </div>
                <StatusLabel tone={item.truthClass === "CORRELATED" ? "warning" : "info"}>
                  {item.truthClass?.replaceAll("_", " ") ?? item.transferDirection ?? "removable"}
                </StatusLabel>
                <code className="truncate text-xs text-muted-foreground" title={item.sha256}>
                  {short(item.sha256)}
                </code>
                <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {relativeObserved(item.observedAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <DataState
            compact
            state="no-data-window"
            title="No removable transfers in window"
            description="No removable-boundary file movement was observed. Temporal proximity is not presented as copy causality."
          />
        )}
      </section>
    </>
  );
}

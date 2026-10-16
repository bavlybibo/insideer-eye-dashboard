"use client";

import { Database, LoaderCircle, Search } from "lucide-react";
import Link from "next/link";

import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataState } from "@/components/ui/data-state";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";

import { relativeObserved } from "./endpoint-control-model";
import {
  EndpointObservationPager,
  observationMetadataNumber,
  observationMetadataString,
  useEndpointObservationPage,
} from "./endpoint-control-observation-query";

function compactHash(value?: string) {
  if (!value) return "Hash unavailable";
  return value.length > 28 ? `${value.slice(0, 14)}...${value.slice(-8)}` : value;
}

export function RegistryView({ agent }: { agent: ManagedAgentRecord }) {
  const observations = useEndpointObservationPage(agent.id, "registry");
  const sensor = agent.sensorStates.find((item) => item.id === "registry_activity");

  if (observations.error) {
    return (
      <DataState
        className="m-4"
        compact
        state="error"
        title="Registry query unavailable"
        description={observations.error}
      />
    );
  }

  if (observations.loading && !observations.data) {
    return (
      <div className="grid min-h-48 place-items-center text-muted-foreground">
        <LoaderCircle className="size-5 animate-spin" />
      </div>
    );
  }

  const events = observations.data?.events ?? [];

  return (
    <div className="p-3">
      <section className="overflow-hidden rounded-xl border border-border/65 bg-background/25">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/55 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Manifested ETW evidence
            </p>
            <h4 className="mt-1 text-sm font-semibold">Persistence-sensitive registry mutations</h4>
          </div>
          <div className="flex items-center gap-2">
            <StatusLabel
              tone={sensor?.state === "active" ? "success" : sensor?.state === "error" ? "danger" : "warning"}
            >
              {sensor?.state ?? "not reported"}
            </StatusLabel>
            <Button asChild size="sm" variant="outline">
              <Link href={`/soc/hunting?agent=${encodeURIComponent(agent.id)}&eventType=registry_persistence_change`}>
                <Search /> Hunt events
              </Link>
            </Button>
          </div>
        </header>
        <EndpointObservationPager {...observations} />
        {events.length ? (
          <div className="divide-y divide-border/50">
            {events.map((event) => {
              const operation = observationMetadataString(event, "registryOperation") ?? "mutation";
              const persistenceKind = observationMetadataString(event, "persistenceKind") ?? "persistence location";
              const keyHash = observationMetadataString(event, "registryKeyHash");
              const pid = event.process?.pid ?? observationMetadataNumber(event, "processId");
              return (
                <article
                  className="grid gap-3 bg-card/25 px-4 py-3 lg:grid-cols-[minmax(12rem,1fr)_minmax(11rem,.8fr)_minmax(14rem,1fr)_8rem] lg:items-center"
                  key={event.eventId}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Database className="size-3.5 shrink-0 text-primary" />
                      <strong className="truncate text-xs">{event.process?.name ?? "Process unavailable"}</strong>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {pid ? `PID ${pid}` : "PID unavailable"} · session {event.process?.sessionId ?? "n/a"}
                    </p>
                  </div>
                  <div>
                    <StatusLabel tone="warning">{operation.replaceAll("_", " ")}</StatusLabel>
                    <p className="mt-1 text-xs text-muted-foreground">{persistenceKind.replaceAll("_", " ")}</p>
                  </div>
                  <div className="min-w-0">
                    <code className="block truncate text-xs text-muted-foreground" title={keyHash}>
                      {compactHash(keyHash)}
                    </code>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {event.source} · {event.correlationId}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground" suppressHydrationWarning>
                    {relativeObserved(event.occurredAt)}
                  </span>
                </article>
              );
            })}
          </div>
        ) : (
          <DataState
            compact
            state={sensor?.state === "not_supported" ? "not-collected" : "observed-zero"}
            title={sensor?.state === "not_supported" ? "Registry provider not supported" : "0 persistence mutations"}
            description={
              sensor?.state === "not_supported"
                ? "The Agent did not report a supported manifested registry provider for this endpoint."
                : "The provider is represented, but no allowlisted persistence mutation was observed in this query window."
            }
          />
        )}
        <p className="border-t border-border/55 px-4 py-3 text-xs leading-5 text-muted-foreground">
          {observations.data?.coverage.statement ??
            "Only allowlisted persistence-sensitive mutation metadata is represented."}{" "}
          Read, open, query and enumerate operations do not become change evidence. Raw key paths and arbitrary registry values are not collected.
        </p>
      </section>
    </div>
  );
}

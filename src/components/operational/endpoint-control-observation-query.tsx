"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { NormalizedTelemetryEvent } from "@/types/insider-risk";
import type { EndpointSessionPresence } from "@/types/agent-control-plane";
export type EndpointObservationKind =
  | "process_current"
  | "process_history"
  | "network"
  | "foreground"
  | "clipboard"
  | "files"
  | "usb"
  | "registry"
  | "session";
export type EndpointObservationPage = {
  kind: EndpointObservationKind;
  coverage: { mode: string; statement: string };
  observationTruth: {
    temporalClass: "CURRENT" | "HISTORY";
    truthClass: import("@/types/insider-risk").BehaviorTruthClass;
    provider: string;
  };
  currentSnapshotTruth?: {
    temporalClass: "CURRENT";
    truthClass: import("@/types/insider-risk").BehaviorTruthClass;
    provider: string;
    availability?: import("@/lib/agents/session-presence-view").SessionPresenceViewState;
    label?: string;
    providerState?: string;
    coverage?: string;
  };
  events: NormalizedTelemetryEvent[];
  currentSessions?: EndpointSessionPresence[];
  total: number;
  page: number;
  pageSize: number;
};

export function useEndpointObservationPage(agentId: string, kind: EndpointObservationKind) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EndpointObservationPage>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);

  useEffect(() => setPage(1), [agentId, kind]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    fetch(`/api/agents/${encodeURIComponent(agentId)}/observations?kind=${kind}&page=${page}&pageSize=50`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error?.message ?? "Observation query failed.");
        setData(payload.data as EndpointObservationPage);
      })
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Observation query failed.");
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [agentId, kind, page]);

  return { data, error, loading, page, setPage };
}

export function EndpointObservationPager({
  data,
  loading,
  page,
  setPage,
}: {
  data?: EndpointObservationPage;
  loading: boolean;
  page: number;
  setPage: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 50)));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-background/25 px-4 py-3">
      <span className="text-xs text-muted-foreground">
        {loading
          ? "Querying endpoint evidence…"
          : `${data?.total ?? 0} observed records · page ${page} of ${pageCount}`}
      </span>
      <div className="flex gap-1">
        <Button
          aria-label="Previous observation page"
          disabled={loading || page <= 1}
          onClick={() => setPage(Math.max(1, page - 1))}
          size="icon"
          variant="ghost"
        >
          <ChevronLeft />
        </Button>
        <Button
          aria-label="Next observation page"
          disabled={loading || page >= pageCount}
          onClick={() => setPage(page + 1)}
          size="icon"
          variant="ghost"
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

export function observationMetadataString(event: NormalizedTelemetryEvent, key: string) {
  const value = event.metadata[key];
  return typeof value === "string" ? value : undefined;
}

export function observationMetadataNumber(event: NormalizedTelemetryEvent, key: string) {
  const value = event.metadata[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
export function EndpointObservationCompactPager({
  observation,
}: {
  observation: ReturnType<typeof useEndpointObservationPage>;
}) {
  const pageCount = Math.max(1, Math.ceil((observation.data?.total ?? 0) / (observation.data?.pageSize ?? 50)));
  return (
    <div className="flex items-center gap-1">
      <span className="mr-1 text-xs text-muted-foreground">{observation.data?.total ?? 0} observed</span>
      <Button
        aria-label="Previous observation page"
        disabled={observation.loading || observation.page <= 1}
        onClick={() => observation.setPage(Math.max(1, observation.page - 1))}
        size="icon"
        variant="ghost"
      >
        <ChevronLeft />
      </Button>
      <Button
        aria-label="Next observation page"
        disabled={observation.loading || observation.page >= pageCount}
        onClick={() => observation.setPage(observation.page + 1)}
        size="icon"
        variant="ghost"
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

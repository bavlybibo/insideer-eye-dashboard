import Link from "next/link";
import { Activity } from "lucide-react";
import type { BehaviorWorkspaceView } from "@/types/behavior-intelligence";
import { label, Tag } from "./workspace-presentation";
import { utcTime } from "./source-readiness";

export function BehaviorSourceEndpoints({ data }: { data?: BehaviorWorkspaceView }) {
  return (
    <section className="behavior-endpoints" aria-label="Reported endpoint sources">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <Activity className="size-4" />
          Reported endpoint sources
        </h2>
        <Link className="text-sm text-primary underline-offset-4 hover:underline" href="/devices">
          Open fleet →
        </Link>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Latest returned source states. Native event loss is not reported here; inspect provider loss on the endpoint.
        These snapshots do not establish daily coverage.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data?.endpoints.map((endpoint) => (
          <article key={endpoint.id} className="min-w-0 space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <Link
                href={"/agents/" + encodeURIComponent(endpoint.id)}
                className="break-all text-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary"
              >
                {endpoint.hostname ?? endpoint.deviceId} →
              </Link>
              <Tag value={endpoint.status} />
            </div>
            <p className="text-sm capitalize">{endpoint.platform}</p>
            <Link className="text-sm text-primary hover:underline" href={"/behavior-intelligence?endpoint=" + encodeURIComponent(endpoint.deviceId)}>
              Inspect activity and users →
            </Link>
            <p className="text-xs text-muted-foreground">Delivery: {label(endpoint.telemetryState)}</p>
            <p className="text-xs text-muted-foreground">Last heartbeat: {utcTime(endpoint.lastHeartbeatAt)}</p>
            <p className="text-xs">
              {data.status === "available"
                ? data.bindings.filter((binding) => binding.device_id === endpoint.deviceId).length +
                  " verified actor binding(s)"
                : "Actor bindings unavailable"}
            </p>
            {endpoint.collection?.length ? (
              <details className="border-t border-border pt-2 text-sm">
                <summary className="cursor-pointer font-medium">{endpoint.collection.length} providers · {endpoint.collection.filter((s) => ["error","degraded"].includes(s.state)).length} need review</summary>
              <ul className="max-h-48 space-y-2 overflow-y-auto pt-2 text-sm">
                {endpoint.collection.map((source) => (
                  <li key={source.id} className="space-y-1">
                    <p className="break-all">{label(source.id)}</p>
                    <div className="flex flex-wrap gap-2">
                      <span>State: {label(source.state)}</span>
                      <span>Coverage: {label(source.coverage)}</span>
                    </div>
                  </li>
                ))}
              </ul>
              </details>
            ) : (
              <p className="text-xs text-muted-foreground">Provider collection states not reported.</p>
            )}
          </article>
        ))}
      </div>
      {data?.status === "available" && !data.endpoints.length ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          No endpoints returned in this environment. Inspect enrollment and source authorization; controlled inputs do
          not establish native connectivity.
        </p>
      ) : null}
    </section>
  );
}

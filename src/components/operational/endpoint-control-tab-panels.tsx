"use client";

import { CheckCircle2, ShieldCheck, Waves } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { EndpointActivitySummary } from "@/types/user-management";
import { EndpointDataRow } from "./endpoint-control-data-row";
import { relativeObserved } from "./endpoint-control-model";
import { canonicalAgentSensors } from "@/features/agents/components/agent-sensor-visualization";
export function PolicyView({ agent }: { agent: ManagedAgentRecord }) {
  const sensors = agent.os === "linux" ? canonicalAgentSensors(agent.sensorStates, agent.os) : canonicalAgentSensors(agent.sensorStates);
  const active = sensors.filter((sensor) => sensor.state === "active").length;
  return (
    <div className="grid gap-3 p-3 lg:grid-cols-[.8fr_1.2fr]">
      <section className="rounded-xl border border-primary/20 bg-primary/[0.025] p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Acknowledged policy</p>
            <h4 className="mt-1 text-sm font-semibold">{agent.policyId}</h4>
          </div>
          <ShieldCheck className="size-5 text-primary" />
        </div>
        <div className="mt-4">
          <EndpointDataRow label="Version" value={agent.policyVersion} />
          <EndpointDataRow
            label="Delivery state"
            tone={
              agent.policyState === "acknowledged" ? "success" : agent.policyState === "failed" ? "danger" : "warning"
            }
            value={agent.policyState}
          />
          <EndpointDataRow
            label="Telemetry"
            tone={agent.telemetryState === "streaming" ? "success" : "warning"}
            value={agent.telemetryState}
          />
          <EndpointDataRow label="Queue" value={`${agent.queuedTelemetryEvents} event(s)`} />
          <EndpointDataRow
            label="Integrity"
            tone={agent.integrityState === "verified" ? "success" : "warning"}
            value={agent.integrityState}
          />
        </div>
      </section>
      <section className="rounded-xl border border-border/65 bg-background/25 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Runtime sensor plane
            </p>
            <h4 className="mt-1 text-sm font-semibold">
              {agent.os === "linux" ? `${active}/${sensors.filter((sensor) => sensor.supported).length} active` : <>{active}/{sensors.length} active</>}
            </h4>
          </div>
          <Waves className="size-5 text-primary" />
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {sensors.map((sensor) => (
            <div className="rounded-lg border border-border/55 bg-card/40 p-2.5" key={sensor.id}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs">{sensor.id.replaceAll("_", " ")}</span>
                <StatusLabel
                  tone={sensor.state === "active" ? "success" : sensor.state === "error" ? "danger" : "warning"}
                >
                  {sensor.state}
                </StatusLabel>
              </div>
              <p className="mt-2 text-xs text-muted-foreground" suppressHydrationWarning>
                {sensor.lastError ??
                  (sensor.lastObservedAt
                    ? `Observed ${relativeObserved(sensor.lastObservedAt)}`
                    : "Awaiting observation")}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function TelemetryView({ agent, activity }: { agent: ManagedAgentRecord; activity?: EndpointActivitySummary }) {
  const cells = [
    ["Hydrated events", activity?.counts.events ?? 0],
    ["Queue depth", agent.queuedTelemetryEvents],
    ["Process states", activity?.counts.activeProcesses ?? 0],
    ["Network paths", activity?.counts.networkConnections ?? 0],
    ["Listeners", activity?.counts.networkListeners ?? 0],
    ["Clipboard changes", activity?.counts.clipboardChanges ?? 0],
    ["Foreground switches", activity?.counts.foregroundSwitches ?? 0],
    ["File operations", activity?.counts.fileOperations ?? 0],
  ] as const;
  return (
    <div className="p-3">
      <div className="grid gap-px overflow-hidden rounded-xl border border-border/65 bg-border/45 sm:grid-cols-2 lg:grid-cols-4">
        {cells.map(([label, value]) => (
          <div className="bg-card/75 p-4" key={label}>
            <span className="text-xs uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
            <strong className="mt-2 block text-xl">{value}</strong>
          </div>
        ))}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-success/20 bg-success/[0.025] p-4">
          <div className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-4 text-success" />
            <div>
              <h4 className="text-xs font-semibold">Privacy-safe runtime truth</h4>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Foreground application is process-name metadata only. Clipboard collection is format/change metadata
                only. File content, keystrokes, screenshots, message content and packet payloads remain outside the
                contract.
              </p>
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-border/65 bg-background/25 p-4">
          <h4 className="text-xs font-semibold">Freshness & transport</h4>
          <div className="mt-2">
            <EndpointDataRow label="Last event" value={relativeObserved(agent.lastEventAt)} />
            <EndpointDataRow label="Last heartbeat" value={relativeObserved(agent.lastHeartbeatAt)} />
            <EndpointDataRow label="Provider" value="PostgreSQL + authenticated Native Agent" />
            <EndpointDataRow label="Truth state" tone="success" value="provider_observed" />
          </div>
        </div>
      </div>
    </div>
  );
}

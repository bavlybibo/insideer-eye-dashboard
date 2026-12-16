import Link from "next/link";
import { ArrowUpRight, Monitor, Server } from "lucide-react";
import { heartbeatAge } from "@/lib/agents/status";
import type { getLiveSituation } from "@/services/operational-views.service";

type Situation = Awaited<ReturnType<typeof getLiveSituation>>;

export function EndpointPulse({ data, canInspect, canViewBehavior, canViewNetwork }: {
  data: Situation;
  canInspect: boolean;
  canViewBehavior: boolean;
  canViewNetwork: boolean;
}) {
  const observed = new Date(data.generatedAt);
  const rows = data.agents.map((agent) => {
    const age = heartbeatAge(agent, observed);
    const fresh = age !== undefined && age <= data.freshnessSeconds;
    return {agent, age, fresh};
  }).sort((a, b) => Number(a.fresh) - Number(b.fresh)
    || b.agent.queuedTelemetryEvents - a.agent.queuedTelemetryEvents
    || a.agent.hostname.localeCompare(b.agent.hostname));
  return (
    <section className="ops-pulse" aria-label="Endpoint delivery">
      <header><strong>Endpoint delivery</strong>
        {canInspect && <Link href="/agents">View fleet <ArrowUpRight size={15} /></Link>}
      </header>
      {!rows.length && <p>No endpoints in this environment.</p>}
      <ul>
        {rows.slice(0, 6).map(({agent, age, fresh}) => {
          const Icon = agent.os === "linux" ? Server : Monitor;
          const device = encodeURIComponent(agent.deviceId);
          const warnings = agent.sensorStates.filter((s) => s.state === "error" || s.state === "degraded").length;
          const elapsed = age === undefined ? "No contact" : age < 120 ? age + "s ago"
            : age < 7200 ? Math.floor(age / 60) + "m ago" : Math.floor(age / 3600) + "h ago";
          return <li key={agent.id}>
            <div className="ops-host"><Icon size={19}/><div>
              <strong>{canInspect ? <Link href={"/agents/" + encodeURIComponent(agent.id)}>{agent.hostname}</Link> : agent.hostname}</strong>
              <small>{agent.os} · {agent.version}</small>
            </div></div>
            <div><small>Heartbeat</small><strong data-tone={fresh ? "current" : "attention"}>{elapsed}</strong></div>
            <div><small>{fresh ? "In queue" : "Last queue"}</small>
              <strong data-tone={agent.queuedTelemetryEvents ? "attention" : ""}>{agent.lastHeartbeatAt ? agent.queuedTelemetryEvents.toLocaleString("en-US") : "Unknown"}</strong>
            </div>
            <div><small>Providers</small><strong>{warnings ? warnings + " to review" : !agent.sensorStates.length ? "Unknown" : agent.sensorStates.filter((s) => s.state === "active").length + " active"}</strong></div>
            <nav aria-label={"Investigate " + agent.hostname}>
              {canViewNetwork && <Link href={"/network?q=" + device}>Network</Link>}
              {canViewBehavior && <Link href={"/behavior-intelligence?endpoint=" + device}>Behavior</Link>}
            </nav>
          </li>;
        })}
      </ul>
      {!!rows.length && <footer>{rows.length > 6 ? "First 6 of " + rows.length + " · " : ""}Stale connections first · Queue depth at last contact · Fresh within {data.freshnessSeconds}s</footer>}
    </section>
  );
}

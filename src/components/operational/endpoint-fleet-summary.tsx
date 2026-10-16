import { cn } from "@/lib/utils";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { DirectoryUser } from "@/types/user-management";

export function EndpointFleetSummary({ agents, users }: { agents: ManagedAgentRecord[]; users: DirectoryUser[] }) {
  const atRisk = users.filter((user) => user.riskScore >= 50).length;
  const offline = agents.filter((agent) => agent.status === "offline").length;
  const highAlerts = users.reduce(
    (sum, user) =>
      sum +
      (user.endpointActivity?.alerts.filter((alert) => alert.severity === "critical" || alert.severity === "high")
        .length ?? 0),
    0,
  );
  const averageHealth = agents.length
    ? Math.round(agents.reduce((sum, agent) => sum + agent.healthScore, 0) / agents.length)
    : 0;
  const cells = [
    {
      label: "Fleet health",
      value: agents.length ? `${averageHealth}/100` : "Not observed",
      tone: agents.length
        ? averageHealth >= 80
          ? "text-success"
          : averageHealth >= 60
            ? "text-warning"
            : "text-danger"
        : "",
    },
    { label: "At risk", value: String(atRisk), tone: "" },
    { label: "Offline", value: String(offline), tone: offline ? "text-warning" : "" },
    { label: "High alerts", value: String(highAlerts), tone: highAlerts ? "text-warning" : "" },
  ];
  return (
    <div className="grid min-w-0 gap-px overflow-hidden rounded-xl border border-border/65 bg-border/50 sm:grid-cols-4 xl:min-w-[560px]">
      {cells.map((cell) => (
        <div className="bg-background/80 p-3" key={cell.label}>
          <span className="text-xs uppercase text-muted-foreground">{cell.label}</span>
          <strong className={cn("mt-1 block text-lg", cell.tone)}>{cell.value}</strong>
        </div>
      ))}
    </div>
  );
}

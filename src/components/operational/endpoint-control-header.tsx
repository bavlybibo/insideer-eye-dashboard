import { HardDrive, Shield, Wifi, WifiOff } from "lucide-react";

import type { EndpointSelection } from "@/components/operational/endpoint-control-model";
import { relativeObserved } from "@/components/operational/endpoint-control-model";
import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function riskTone(selection: EndpointSelection) {
  const user = selection.user;
  if (!user) return "info" as const;
  if (user.riskScore >= 75) return "danger" as const;
  if (user.riskScore >= 50) return "warning" as const;
  return "success" as const;
}

export function EndpointHeader({ selection }: { selection: EndpointSelection }) {
  const activity = selection.activity;
  const agent = selection.agent;
  const user = selection.user;

  return (
    <section className="border-b border-border/70 p-4 sm:p-5">
      <div className="flex flex-col gap-4 2xl:flex-row 2xl:items-start 2xl:justify-between">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-primary/22 bg-primary/7 text-primary">
            <HardDrive className="size-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-semibold">{agent.hostname}</h2>
              <StatusLabel tone={riskTone(selection)}>{user ? `${user.riskScore} risk` : "Unattributed"}</StatusLabel>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {user?.email ?? agent.owner ?? "No enrollment owner"} · {agent.departmentName} · {agent.siteName}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
              {[agent.os, `Agent ${agent.version}`, agent.channel, agent.architecture].map((label) => (
                <span className="rounded-md border border-border px-2 py-1" key={label}>
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:min-w-[430px]">
          <div className="rounded-lg border border-border/55 bg-background/30 p-2.5">
            <span className="text-xs text-muted-foreground">Connection</span>
            <strong
              className={cn(
                "mt-1 flex items-center gap-1.5 text-xs",
                agent.status === "offline" ? "text-danger" : "text-success",
              )}
            >
              {agent.status === "offline" ? <WifiOff className="size-3.5" /> : <Wifi className="size-3.5" />}
              {agent.status === "offline" ? "Offline" : "Connected"}
            </strong>
          </div>
          <div className="rounded-lg border border-border/55 bg-background/30 p-2.5">
            <span className="text-xs text-muted-foreground">Agent health</span>
            <strong className="mt-1 flex items-center gap-1.5 text-xs">
              <Shield className="size-3.5 text-primary" /> {agent.healthScore}/100
            </strong>
          </div>
          <div className="rounded-lg border border-border/55 bg-background/30 p-2.5">
            <span className="text-xs text-muted-foreground">Last seen</span>
            <strong className="mt-1 block text-xs" suppressHydrationWarning>
              {relativeObserved(agent.lastHeartbeatAt)}
            </strong>
          </div>
          <div className="rounded-lg border border-border/55 bg-background/30 p-2.5">
            <span className="text-xs text-muted-foreground">Policy</span>
            <strong className="mt-1 block truncate text-xs">{agent.policyState}</strong>
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Enrollment owner", agent.owner || "Not attributed"],
          ["Foreground", activity?.foregroundApplication?.processName ?? "Not observed"],
          [
            "Clipboard",
            activity?.clipboardActivity
              ? `${activity.clipboardActivity.formatCategory ?? "metadata"} · no content`
              : "Not observed",
          ],
          ["USB history", `${activity?.counts.connectedUsbDevices ?? 0} recent connected`],
          ["Network", `${activity?.counts.networkConnections ?? 0} paths`],
          ["Alerts", `${activity?.counts.alerts ?? 0} correlated`],
        ].map(([label, value]) => (
          <div className="rounded-xl border border-border/55 bg-background/25 p-3" key={label}>
            <span className="text-xs text-muted-foreground">{label}</span>
            <strong className="mt-1 block truncate text-xs">{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

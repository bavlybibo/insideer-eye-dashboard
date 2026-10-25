"use client";

import { WorkspacePriorityStrip } from "@/components/experience/workspace-polish";
import type { ManagedAgentRecord } from "@/types/agent-control-plane";
import type { DirectoryUser } from "@/types/user-management";

export function EndpointControlPriorities({
  agents,
  users,
  canCommand,
}: {
  agents: ManagedAgentRecord[];
  users: DirectoryUser[];
  canCommand: boolean;
}) {
  const offlineCount = agents.filter((agent) => agent.status === "offline").length;
  const elevatedRiskCount = users.filter((user) => user.riskScore >= 50).length;
  const highAlertCount = users.reduce(
    (sum, user) => sum + (user.endpointActivity?.alerts.filter((alert) => alert.severity === "critical" || alert.severity === "high").length ?? 0),
    0,
  );

  return (
    <WorkspacePriorityStrip
      className="mt-4"
      description="Fleet conditions that should influence which endpoint you open first."
      items={[
        { id: "offline", label: "Offline endpoints", value: offlineCount, detail: `${agents.length - offlineCount} connected or reporting`, tone: offlineCount ? "warning" : "success" },
        { id: "risk", label: "Elevated user risk", value: elevatedRiskCount, detail: "Users at risk score 50 or above", tone: elevatedRiskCount ? "warning" : "success" },
        { id: "alerts", label: "High-severity alerts", value: highAlertCount, detail: "Critical and high endpoint detections", tone: highAlertCount ? "critical" : "success", href: "/alerts" },
        {
          id: "actions",
          label: "Response actions",
          value: canCommand ? (agents.length ? "Available" : "No target") : "View only",
          detail: canCommand
            ? agents.length
              ? "Subject to endpoint state and authorization"
              : "Requires a connected managed endpoint"
            : "Your role cannot issue endpoint actions",
          tone: canCommand && agents.length ? "info" : "neutral",
        },
      ]}
    />
  );
}

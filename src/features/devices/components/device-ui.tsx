import { CircleAlert, CircleCheck, CircleOff, LoaderCircle, LockKeyhole, ShieldAlert } from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AgentStatus, DeviceStatus, PatchStatus } from "@/types/device";
import type { RiskLevel } from "@/types/risk";

export function RiskScoreBadge({ score, level }: { score: number; level: RiskLevel }) {
  const tone = level === "critical" ? "danger" : level === "high" || level === "medium" ? "warning" : "success";
  return <StatusLabel tone={tone} className="min-w-11 justify-center">{score}</StatusLabel>;
}

export function DeviceStatusBadge({ status }: { status: DeviceStatus }) {
  const config = {
    online: { tone: "success" as const, icon: CircleCheck, label: "Online" },
    offline: { tone: "neutral" as const, icon: CircleOff, label: "Offline" },
    isolated: { tone: "danger" as const, icon: LockKeyhole, label: "Isolated" },
    degraded: { tone: "warning" as const, icon: CircleAlert, label: "Degraded" },
  }[status];
  const Icon = config.icon;
  return <StatusLabel tone={config.tone}><Icon className="size-3" />{config.label}</StatusLabel>;
}

export function AgentStatusIndicator({ status }: { status: AgentStatus }) {
  const config = {
    connected: { dot: "bg-success", text: "text-success", label: "Connected" },
    stale: { dot: "bg-warning", text: "text-warning", label: "Stale" },
    disconnected: { dot: "bg-muted-foreground", text: "text-muted-foreground", label: "Disconnected" },
  }[status];
  return <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", config.text)}><span className={cn("size-1.5 rounded-full", config.dot)} />{config.label}</span>;
}

export function PatchStatusBadge({ status }: { status: PatchStatus }) {
  const config = {
    current: { tone: "success" as const, icon: CircleCheck, label: "Current" },
    important: { tone: "warning" as const, icon: CircleAlert, label: "Important" },
    critical: { tone: "danger" as const, icon: ShieldAlert, label: "Critical" },
    unknown: { tone: "neutral" as const, icon: LoaderCircle, label: "Unknown" },
  }[status];
  const Icon = config.icon;
  return <StatusLabel tone={config.tone}><Icon className="size-3" />{config.label}</StatusLabel>;
}

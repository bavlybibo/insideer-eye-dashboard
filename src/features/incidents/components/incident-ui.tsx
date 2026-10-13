import {
  Activity,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  CircleX,
  DatabaseZap,
  FileWarning,
  Fingerprint,
  Network,
  ShieldAlert,
} from "lucide-react";

import { StatusLabel } from "@/components/ui/badge";
import { INCIDENT_WORKFLOW_LABELS, SECURITY_SEVERITY_LABELS } from "@/config/status-taxonomy";
import { cn } from "@/lib/utils";
import type { IncidentCategory, IncidentSeverity, IncidentStatus } from "@/types/incident";

export function IncidentSeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const tone = severity === "critical" ? "danger" : severity === "high" || severity === "medium" ? "warning" : "success";
  return <StatusLabel tone={tone}>{SECURITY_SEVERITY_LABELS[severity]}</StatusLabel>;
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const config = {
    new: { tone: "info" as const, icon: CircleDot },
    investigating: { tone: "warning" as const, icon: Activity },
    contained: { tone: "success" as const, icon: CirclePause },
    monitoring: { tone: "info" as const, icon: CircleDashed },
    resolved: { tone: "success" as const, icon: CircleCheck },
    "false-positive": { tone: "neutral" as const, icon: CircleX },
  }[status];
  const Icon = config.icon;
  return <StatusLabel tone={config.tone}><Icon className="size-3" />{INCIDENT_WORKFLOW_LABELS[status]}</StatusLabel>;
}

export function IncidentCategoryIcon({ category, className }: { category: IncidentCategory; className?: string }) {
  const Icon = {
    malware: ShieldAlert,
    "data-protection": DatabaseZap,
    identity: Fingerprint,
    network: Network,
    vulnerability: FileWarning,
    policy: ShieldAlert,
  }[category];
  return <Icon className={cn("size-4", className)} />;
}

import { BarChart3, FileCheck2, FileClock, HardDrive, Network, Search, ShieldAlert, UserRound } from "lucide-react";

import type { Permission } from "@/types/auth";

export type CommandEntry = {
  id: string;
  label: string;
  description: string;
  group: string;
  href?: string;
  action?: () => void;
  icon: typeof Search;
  aliases?: string[];
  shortcut?: string;
};
export const operationalCommands: Array<
  Omit<CommandEntry, "id"> & { id: string; permission: Permission }
> = [
  {
    id: "critical-devices", label: "Critical devices", description: "Open managed endpoints with critical risk.",
    group: "Focused operations", href: "/devices?risk=critical", icon: HardDrive, aliases: ["high risk endpoints", "urgent devices"], shortcut: "G D", permission: "devices.view",
  },
  {
    id: "privileged-users", label: "Privileged identity review", description: "Review endpoint-attributed users and access posture.",
    group: "Focused operations", href: "/users?focus=privileged", icon: UserRound, aliases: ["admin users", "access review"], shortcut: "G U", permission: "users.view",
  },
  {
    id: "critical-incidents", label: "Critical incidents", description: "Open the evidence-backed incident queue filtered to critical severity.",
    group: "Focused operations", href: "/incidents?severity=critical", icon: ShieldAlert, aliases: ["p1 incidents", "urgent investigations"], shortcut: "G I", permission: "incidents.view",
  },
  {
    id: "live-analytics", label: "Live analytics", description: "Review endpoint evidence, applications, network activity and explicit detections.",
    group: "Focused operations", href: "/analytics", icon: BarChart3, aliases: ["risk trends", "endpoint analytics"], shortcut: "G R", permission: "analytics.view",
  },
  {
    id: "policy-control", label: "Agent policy", description: "Review and tune the policy currently delivered to managed Agents.",
    group: "Focused operations", href: "/policies", icon: FileCheck2, aliases: ["risk policy", "agent controls"], shortcut: "G P", permission: "policies.view",
  },
  {
    id: "network-investigations", label: "Network investigations", description: "Open process-to-destination investigations and evidence.",
    group: "Focused operations", href: "/network/investigations", icon: Network, aliases: ["network evidence", "suspicious connections"], shortcut: "G N", permission: "network.view",
  },
  {
    id: "audit-failures", label: "Failed governed changes", description: "Review failed or incomplete actions in the audit ledger.",
    group: "Focused operations", href: "/audit?result=failure", icon: FileClock, aliases: ["audit failures", "failed actions"], permission: "audit.view",
  },
];
export const shortcutRoutes: Record<string, { href: string; permission: Permission }> = {
  d: { href: "/devices", permission: "devices.view" },
  u: { href: "/users", permission: "users.view" },
  i: { href: "/incidents", permission: "incidents.view" },
  r: { href: "/analytics", permission: "analytics.view" },
  p: { href: "/policies", permission: "policies.view" },
  n: { href: "/network", permission: "network.view" },
};

import {
  Activity,
  AppWindow,
  BarChart3,
  BellRing,
  Building2,
  FileClock,
  Gauge,
  HardDrive,
  KeyRound,
  MessageSquareMore,
  Network,
  PlugZap,
  RadioTower,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Telescope,
  UserRound,
  Users,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

import type { Permission } from "@/types/auth";

export type WorkspaceAreaId = "command" | "soc" | "assets" | "operations" | "administration" | "employee";
export type WorkspaceAreaLabel = "Command" | "SOC" | "Assets" | "Operations" | "Administration" | "My workspace";

export type WorkspaceDefinition = {
  label: string;
  href: string;
  icon: LucideIcon;
  permissions?: readonly Permission[];
  areaId: WorkspaceAreaId;
  areaLabel: WorkspaceAreaLabel;
  description: string;
};

export type WorkspaceAreaDefinition = {
  id: WorkspaceAreaId;
  label: WorkspaceAreaLabel;
  href: string;
  icon: LucideIcon;
  permissions?: readonly Permission[];
  description: string;
};

/**
 * Canonical navigation/product-area registry.
 * Sidebar, command palette and contextual shell derive from this list so routes cannot drift.
 */
export const WORKSPACE_AREAS: readonly WorkspaceAreaDefinition[] = [
  { id: "command", label: "Command", href: "/", icon: Gauge, permissions: ["dashboard.view"], description: "Current operating state and evidence-backed attention." },
  { id: "soc", label: "SOC", href: "/incidents", icon: ShieldAlert, permissions: ["incidents.view", "soc.view"], description: "Detection triage, investigation, hunting and exposure." },
  { id: "assets", label: "Assets", href: "/devices", icon: HardDrive, permissions: ["devices.view", "users.view", "applications.view", "network.view"], description: "Devices, identities, applications and network relationships." },
  { id: "operations", label: "Operations", href: "/support", icon: SlidersHorizontal, permissions: ["support.view", "agents.view", "policies.view", "remediation.view"], description: "Employee support, endpoint control, policy and update operations." },
  { id: "administration", label: "Administration", href: "/agents", icon: Settings, permissions: ["agents.view", "audit.view", "settings.view"], description: "Agent lifecycle, accountability and platform health." },
  { id: "employee", label: "My workspace", href: "/employee", icon: UserRound, permissions: ["employee.portal"], description: "Personal device, support, privacy and employee-facing security context." },
] as const;

export const WORKSPACES: readonly WorkspaceDefinition[] = [
  { label: "Home", href: "/employee", icon: Gauge, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Device attention, protection, support, and your next action." },
  { label: "My Device", href: "/my-device", icon: HardDrive, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Current health and protection context for your managed device." },
  { label: "Notifications", href: "/my-notifications", icon: BellRing, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Support, consent, and device updates that may need attention." },
  { label: "Support", href: "/my-support", icon: MessageSquareMore, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Your cases, conversation, technician identity, and consent state." },
  { label: "Privacy & Access", href: "/privacy-access", icon: ShieldCheck, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Collection boundaries and attended-access truth." },
  { label: "Settings", href: "/my-settings", icon: Settings, permissions: ["employee.portal"], areaId: "employee", areaLabel: "My workspace", description: "Local display and portal update preferences." },

  { label: "Overview", href: "/", icon: Gauge, permissions: ["dashboard.view"], areaId: "command", areaLabel: "Command", description: "Current operating state, attention and recent evidence." },
  { label: "Analytics", href: "/analytics", icon: BarChart3, permissions: ["analytics.view"], areaId: "command", areaLabel: "Command", description: "Operational trends and evidence distribution." },

  { label: "Behavior Intelligence", href: "/behavior-intelligence", icon: Activity, permissions: ["risk.view"], areaId: "soc", areaLabel: "SOC", description: "End-of-day scores, coverage, baselines and analyst evidence." },
  { label: "Incidents", href: "/incidents", icon: ShieldAlert, permissions: ["incidents.view"], areaId: "soc", areaLabel: "SOC", description: "Incident queue and investigation workbench." },
  { label: "Detections", href: "/alerts", icon: BellRing, permissions: ["incidents.view"], areaId: "soc", areaLabel: "SOC", description: "Deduplicated detection queue with lifecycle and evidence." },
  { label: "Detection Lab", href: "/soc/detections", icon: Activity, permissions: ["detections.view"], areaId: "soc", areaLabel: "SOC", description: "Rule lifecycle, efficacy, coverage and production-readiness evidence." },
  { label: "Hunting", href: "/soc/hunting", icon: Telescope, permissions: ["hunting.view"], areaId: "soc", areaLabel: "SOC", description: "Query studio, saved hunts, backtesting and detection rule engineering." },
  { label: "Exposure", href: "/soc/exposure", icon: ShieldAlert, permissions: ["soc.view"], areaId: "soc", areaLabel: "SOC", description: "Fleet software exposure and provider-backed prioritization." },
  { label: "Entity Graph", href: "/soc/entity-graph", icon: Waypoints, permissions: ["soc.view"], areaId: "soc", areaLabel: "SOC", description: "Evidence-scoped entity relationships, criticality and attack paths." },

  { label: "Devices", href: "/devices", icon: HardDrive, permissions: ["devices.view", "agents.view"], areaId: "assets", areaLabel: "Assets", description: "Managed endpoint inventory, posture and risk." },
  { label: "Users", href: "/users", icon: Users, permissions: ["users.view"], areaId: "assets", areaLabel: "Assets", description: "Endpoint-attributed identity context and activity." },
  { label: "Applications", href: "/applications", icon: AppWindow, permissions: ["applications.view"], areaId: "assets", areaLabel: "Assets", description: "Observed application lifecycle and endpoint context." },
  { label: "Network", href: "/network", icon: Network, permissions: ["network.view"], areaId: "assets", areaLabel: "Assets", description: "Process-to-destination network attribution." },

  { label: "Support", href: "/support", icon: MessageSquareMore, permissions: ["support.view"], areaId: "operations", areaLabel: "Operations", description: "Employee tickets, IT/Security communication, delivery receipts and attended remote support." },
  { label: "Endpoint Control", href: "/endpoint-control", icon: SlidersHorizontal, permissions: ["agents.view"], areaId: "operations", areaLabel: "Operations", description: "Safe authenticated endpoint actions and local control state." },
  { label: "Policies", href: "/policies", icon: ShieldCheck, permissions: ["policies.view"], areaId: "operations", areaLabel: "Operations", description: "Agent policy, risk rules and rollout state." },
  { label: "Endpoint Remediation", href: "/updates", icon: RefreshCw, permissions: ["remediation.view"], areaId: "operations", areaLabel: "Operations", description: "Trusted patch catalog, staged remediation rings, provider execution and evidence-based verification." },

  { label: "Agents", href: "/agents", icon: RadioTower, permissions: ["agents.view"], areaId: "administration", areaLabel: "Administration", description: "Enrollment, Agent health and command delivery." },
  { label: "Team", href: "/team", icon: Users, permissions: ["team.view"], areaId: "administration", areaLabel: "Administration", description: "Operational team context and ownership." },
  { label: "Identity & Access", href: "/admin/identity-access", icon: KeyRound, permissions: ["access.view"], areaId: "administration", areaLabel: "Administration", description: "Authoritative principals, scopes, roles, sessions and authority history." },
  { label: "Audit", href: "/audit", icon: FileClock, permissions: ["audit.view"], areaId: "administration", areaLabel: "Administration", description: "Command, policy and security accountability trail." },
  { label: "Enterprise Platform", href: "/enterprise-platform", icon: Building2, permissions: ["organization.platform_health.view"], areaId: "administration", areaLabel: "Administration", description: "Enterprise SSO, SCIM, RLS, database HA and recovery posture." },
  { label: "Data Fabric", href: "/integrations", icon: PlugZap, permissions: ["integrations.view"], areaId: "administration", areaLabel: "Administration", description: "Third-party security data ingestion, OCSF normalization, governed export and platform observability posture." },
  { label: "Platform Health", href: "/platform-health", icon: Activity, permissions: ["soc.view"], areaId: "administration", areaLabel: "Administration", description: "SLO, scheduler, update-ring, scale and recovery evidence." },
  { label: "Settings", href: "/settings", icon: Settings, permissions: ["settings.view"], areaId: "administration", areaLabel: "Administration", description: "Interface preferences and runtime boundaries." },
] as const;

export function workspaceForPath(pathname: string): WorkspaceDefinition | undefined {
  return [...WORKSPACES]
    .filter((item) => pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)))
    .sort((left, right) => right.href.length - left.href.length)[0];
}

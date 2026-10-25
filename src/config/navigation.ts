import { hasAnyPermission } from "@/config/rbac";
import { WORKSPACES, workspaceForPath, type WorkspaceAreaLabel } from "@/config/workspace-registry";
import type { ResolvedWorkspacePersona } from "@/types/experience";
import type { NavigationBadge, NavigationCountState, NavigationGroup, NavigationItem } from "@/types/navigation";
import type { UserRole } from "@/types/user";

const focusedItems: readonly NavigationItem[] = WORKSPACES.map((workspace) => ({
  label: workspace.label,
  href: workspace.href,
  icon: workspace.icon,
  permissions: workspace.permissions,
  defaultGroup: workspace.areaLabel,
  description: workspace.description,
}));

export type NavigationAvailabilityContext = {
  workspacePersona?: ResolvedWorkspacePersona;
  navigationCounts?: Readonly<Record<string, NavigationCountState>>;
  featureContext?: unknown;
  featureOverrides?: unknown;
  capabilities?: ReadonlySet<string>;
  moduleStates?: Readonly<Record<string, unknown>>;
};

function countBadge(count: NavigationCountState | undefined): NavigationBadge | undefined {
  if (!count || count.value === undefined || count.state === "unavailable") return undefined;
  return {
    label: String(count.value),
    tone: count.state === "degraded" || count.state === "delayed" ? "warning" : "info",
    truthState: count.state,
    source: count.source,
    updatedAt: count.updatedAt,
  };
}

function authorizedItems(role: UserRole, availability: NavigationAvailabilityContext) {
  return focusedItems
    .filter((item) => {
      if (!item.permissions?.length) return true;
      if (availability.capabilities) {
        return item.permissions.some((permission) => availability.capabilities?.has(permission));
      }
      return hasAnyPermission(role, item.permissions);
    })
    .map((item) => ({ ...item, badge: countBadge(availability.navigationCounts?.[item.href]) }));
}

const navigationGroupOrder: Record<UserRole, readonly WorkspaceAreaLabel[]> = {
  super_admin: ["Command", "SOC", "Assets", "Operations", "Administration"],
  it_admin: ["Command", "Operations", "Assets", "SOC", "Administration"],
  soc_analyst: ["Command", "SOC", "Assets", "Operations", "Administration"],
  it_operator: ["Command", "Operations", "Assets", "SOC", "Administration"],
  employee: ["My workspace"],
};

function buildNavigationGroups(role: UserRole, availability: NavigationAvailabilityContext = {}): NavigationGroup[] {
  const items = authorizedItems(role, availability);
  return navigationGroupOrder[role]
    .map((label) => ({ label, items: items.filter((item) => item.defaultGroup === label) }))
    .filter((entry) => entry.items.length > 0);
}

export const navigationGroups: NavigationGroup[] = buildNavigationGroups("it_admin");

export function getNavigationGroupsForRole(role: UserRole, availability: NavigationAvailabilityContext = {}) {
  return buildNavigationGroups(role, availability);
}

export function getCommandItemsForRole(role: UserRole, availability: NavigationAvailabilityContext = {}) {
  return authorizedItems(role, availability).map((item) => ({ ...item, group: item.defaultGroup ?? "Focused operations" }));
}

export function getOperatorSearchCopy(role: UserRole) {
  switch (role) {
    case "soc_analyst":
      return "incidents, detections, users, devices, and evidence";
    case "it_operator":
      return "devices, users, support, policies, and updates";
    case "it_admin":
      return "devices, support, policies, users, and platform operations";
    case "super_admin":
      return "platform, users, devices, incidents, audit, and settings";
    case "employee":
      return "profile";
  }
}

export function getNavigationItemByPath(pathname: string): NavigationItem | undefined {
  const workspace = workspaceForPath(pathname);
  if (!workspace) return undefined;
  return focusedItems.find((item) => item.href === workspace.href);
}

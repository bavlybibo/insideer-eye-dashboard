import { hasAnyPermission } from "@/config/rbac";
import { WORKSPACE_AREAS, WORKSPACES, workspaceForPath, type WorkspaceAreaId } from "@/config/workspace-registry";
import type { Permission } from "@/types/auth";
import type { UserRole } from "@/types/user";
import type { LucideIcon } from "lucide-react";

export type ProductAreaId = WorkspaceAreaId;
export type ProductAreaLink = { label: string; href: string; icon: LucideIcon; permissions?: readonly Permission[]; description: string };
export type ProductArea = ProductAreaLink & { id: ProductAreaId; matchPrefixes: readonly string[]; contextLinks: readonly ProductAreaLink[] };

export const PRODUCT_AREAS: readonly ProductArea[] = WORKSPACE_AREAS.map((area) => {
  const links = WORKSPACES.filter((workspace) => workspace.areaId === area.id);
  return {
    ...area,
    matchPrefixes: links.filter((link) => link.href !== "/").map((link) => link.href),
    contextLinks: links.map(({ label, href, icon, permissions, description }) => ({ label, href, icon, permissions, description })),
  };
});

export function getProductAreaForPath(pathname: string): ProductArea {
  const workspace = workspaceForPath(pathname);
  if (workspace) return PRODUCT_AREAS.find((area) => area.id === workspace.areaId) ?? PRODUCT_AREAS[0];
  return PRODUCT_AREAS[0];
}

export function getAuthorizedProductAreas(role: UserRole): ProductArea[] {
  return PRODUCT_AREAS.filter((area) => hasAnyPermission(role, area.permissions));
}

export function getAuthorizedContextLinks(area: ProductArea, role: UserRole): ProductAreaLink[] {
  return area.contextLinks.filter((link) => hasAnyPermission(role, link.permissions));
}

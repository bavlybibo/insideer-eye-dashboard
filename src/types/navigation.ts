import type { LucideIcon } from "lucide-react";

import type { Permission } from "@/types/auth";
import type { DataTruthState } from "@/types/data-truth";
import type { ResolvedWorkspacePersona } from "@/types/experience";
import type { FeatureFlagName } from "@/types/feature-flags";
import type { ModuleOperationalState } from "@/platform/modules/types";

export type NavigationTruthState = Exclude<DataTruthState, "inferred">;

export type NavigationBadge = {
  label: string;
  tone: "danger" | "warning" | "info";
  truthState?: NavigationTruthState;
  source?: string;
  updatedAt?: string;
};

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: NavigationBadge;
  disabled?: boolean;
  disabledReason?: string;
  permissions?: readonly Permission[];
  featureFlag?: FeatureFlagName;
  requiredCapability?: string;
  moduleId?: string;
  moduleState?: ModuleOperationalState;
  description?: string;
  defaultGroup?: string;
  groupByPersona?: Partial<Record<ResolvedWorkspacePersona, string>>;
  priority?: number;
};

export type NavigationGroup = {
  label: string;
  items: NavigationItem[];
};

export type NavigationCountState = {
  state: NavigationTruthState;
  value?: number;
  source: string;
  updatedAt?: string;
  detail?: string;
};

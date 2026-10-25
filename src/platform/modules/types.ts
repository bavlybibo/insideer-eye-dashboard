import type { Permission } from "@/types/auth";
import type { FeatureFlagName } from "@/types/feature-flags";
import type { ResolvedWorkspacePersona } from "@/types/experience";

export type InsideerModuleCategory =
  | "core"
  | "endpoint"
  | "network"
  | "identity"
  | "rules"
  | "dlp"
  | "insider-risk"
  | "reporting"
  | "integration";

export type ModuleOperationalState =
  | "enabled"
  | "disabled"
  | "degraded"
  | "unconfigured"
  | "demo";

export type ModuleRouteRegistration = {
  id: string;
  path: string;
  label: string;
  description: string;
  permissions?: readonly Permission[];
  featureFlag?: FeatureFlagName;
  requiredCapability?: string;
};

export type ModuleNavigationRegistration = {
  id: string;
  routeId: string;
  label: string;
  iconKey: ModuleIconKey;
  defaultGroup: string;
  groupByPersona?: Partial<Record<ResolvedWorkspacePersona, string>>;
  priority?: number;
};

export type ModulePermissionRegistration = {
  permission: Permission;
  description: string;
};

export type ModuleCapabilityRegistration = {
  id: string;
  description: string;
  dependsOn?: readonly string[];
};

export type EntityWorkspaceExtension = {
  id: string;
  entityType: "device" | "user" | "identity" | "incident" | "decision" | "policy";
  label: string;
  route: string;
  requiredCapability?: string;
  permissions?: readonly Permission[];
  priority?: number;
};

export type CommandRegistration = {
  id: string;
  label: string;
  description: string;
  route: string;
  permissions?: readonly Permission[];
  requiredCapability?: string;
};

export type SearchProviderRegistration = {
  id: string;
  entityTypes: readonly string[];
  requiredCapability?: string;
};

export type DashboardWidgetRegistration = {
  id: string;
  label: string;
  requiredCapability?: string;
  personas?: readonly ResolvedWorkspacePersona[];
};

export type SettingsPageRegistration = {
  id: string;
  label: string;
  route: string;
  permissions?: readonly Permission[];
};

export type EventSubscriptionRegistration = {
  event: string;
  purpose: string;
};

export type ModuleHealthProvider = {
  providerId: "agent";
};

export type ModuleIconKey =
  | "network"
  | "rules"
  | "all-tools"
  | "module";

export type InsideerModuleManifest = {
  id: string;
  name: string;
  description: string;
  version: string;
  category: InsideerModuleCategory;
  trustedSource: "local-package" | "server-signed-manifest";
  state: ModuleOperationalState;
  routes: readonly ModuleRouteRegistration[];
  navigation: readonly ModuleNavigationRegistration[];
  permissions: readonly ModulePermissionRegistration[];
  capabilities: readonly ModuleCapabilityRegistration[];
  entityExtensions: readonly EntityWorkspaceExtension[];
  commands: readonly CommandRegistration[];
  searchProviders: readonly SearchProviderRegistration[];
  dashboardWidgets: readonly DashboardWidgetRegistration[];
  settingsPages: readonly SettingsPageRegistration[];
  eventSubscriptions: readonly EventSubscriptionRegistration[];
  healthProvider?: ModuleHealthProvider;
  configurationSchema?: unknown;
};

export type ModuleRegistrationIssue = {
  code:
    | "INVALID_MANIFEST"
    | "DUPLICATE_MODULE_ID"
    | "DUPLICATE_ROUTE"
    | "DUPLICATE_EXTENSION"
    | "UNKNOWN_PERMISSION"
    | "UNKNOWN_ROUTE_REFERENCE"
    | "CAPABILITY_DEPENDENCY_MISSING";
  moduleId: string;
  detail: string;
};

export type ModuleRegistrationResult =
  | { ok: true; manifest: InsideerModuleManifest }
  | { ok: false; issues: ModuleRegistrationIssue[] };

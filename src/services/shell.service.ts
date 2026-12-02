import "server-only";

import { CONTROL_PLANE_ENVIRONMENTS } from "@/config/tenant-defaults";
import { findTenantAuthContextByScope } from "@/lib/auth/tenant-context";
import { scopedShellContext, shellDeploymentMode } from "@/lib/scoped-shell-context";
import type { EntityScope } from "@/types/tenancy";
import { resolveShellProviderMode, type ShellProviderMode } from "@/services/provider-mode";
import { registeredModules } from "@/platform/modules/catalog";
import type { RuntimeModuleHealth } from "@/platform/module-health/types";
import type { ShellData, ShellProviderState } from "@/types/shell";

function providerState(id: ShellProviderState["id"], label: string, mode: ShellProviderMode): ShellProviderState {
  if (mode === "disabled") return { id, label, mode, state: "awaiting-service", detail: "Provider is not configured." };
  return { id, label, mode, state: "awaiting-service", detail: "Provider configured; connectivity and operational evidence have not been observed by this shell." };
}

function moduleHealthFromAgent(): RuntimeModuleHealth[] {
  return registeredModules.map((manifest) => ({
    moduleId: manifest.id,
    state: "unconfigured",
    label: manifest.name,
    detail: "Module availability, authorization and execution must be verified in its evidence-bearing workspace.",
    source: "shell-provider",
  }));
}

export async function getShellData(scope: EntityScope): Promise<ShellData> {
  const context = scopedShellContext(scope, CONTROL_PLANE_ENVIRONMENTS, findTenantAuthContextByScope(scope)?.displayName);
  const notifications: ShellData["notifications"] = [];
  const agentMode = resolveShellProviderMode(process.env.INSIDEER_AGENT_PROVIDER, "Agent");
  const agentState = providerState("agent", "Agent Control Plane", agentMode);
  const providerStates: ShellProviderState[] = [
    providerState("identity", "Identity Directory", resolveShellProviderMode(process.env.INSIDEER_IDENTITY_PROVIDER, "Identity")),
    agentState,
    providerState("device", "Device Inventory", resolveShellProviderMode(process.env.INSIDEER_DEVICE_PROVIDER, "Device")),
  ];
  const moduleHealth = moduleHealthFromAgent();
  const observedAt = new Date().toISOString();
  const connectedCount = providerStates.filter((provider) => provider.state === "connected").length;
  const degradedCount = providerStates.filter((provider) => provider.state === "degraded").length;
  const awaitingCount = providerStates.filter((provider) => provider.state === "awaiting-service").length;
  const providerTruthState = degradedCount > 0 ? "stale" : awaitingCount > 0 ? "unavailable" : "live";

  return {
    context,
    environments: [context.environment],
    defaultEnvironmentId: context.environment.id,
    notifications,
    attentionCount: 0,
    providerStates,
    operationalContext: {
      providerState: providerTruthState,
      providerLabel: "Provider connectivity not verified by shell",
      observedAt,
      currentFocus: { value: null, state: "unavailable", source: "Evidence-bearing workspaces", reason: "No scoped endpoint evidence was queried by this shell." },
      confidence: { value: null, state: "unavailable", observedAt, source: "Evidence-bearing workspaces", reason: "Provider configuration does not establish evidence confidence or response readiness." },
      freshness: { value: observedAt, state: providerTruthState, observedAt, source: "Shell API" },
      evidenceCount: { value: null, state: "unavailable", observedAt, source: "Evidence repositories", reason: "Evidence counts are scoped to individual workspaces." },
    },
    moduleHealth,
    navigationCounts: {
      "/alerts": { state: "unavailable", source: "Alert repository", detail: "Open alert count is loaded in the alert workspace." },
      "/incidents": { state: "unavailable", source: "Incident provider", detail: "Open incident count is loaded in the incident workspace." },
    },
    serviceSummary: {
      mode: shellDeploymentMode(process.env.INSIDEER_ENVIRONMENT),
      coreStatus: "operational",
      externalServicesConnected: connectedCount,
      externalServicesDegraded: degradedCount,
      externalServicesUnavailable: awaitingCount,
      lastUpdatedAt: observedAt,
      label: "Shell available · endpoint connectivity not verified",
    },
  };
}

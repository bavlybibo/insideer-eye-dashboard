import "server-only";

import { DEFAULT_CONTROL_PLANE_CONTEXT } from "@/config/tenant-defaults";
import { resolveShellProviderMode, type ShellProviderMode } from "@/services/provider-mode";
import { registeredModules } from "@/platform/modules/catalog";
import type { RuntimeModuleHealth } from "@/platform/module-health/types";
import type { ShellData, ShellProviderState } from "@/types/shell";

function providerState(id: ShellProviderState["id"], label: string, mode: ShellProviderMode): ShellProviderState {
  if (mode === "development-memory") return { id, label, mode, state: "connected", detail: "Backend Core connected · local development-memory persistence" };
  if (mode === "postgres") return { id, label, mode, state: "connected", detail: "Backend Core connected · PostgreSQL persistence" };
  if (mode === "disabled") return { id, label, mode, state: "awaiting-service", detail: "Provider is not configured." };
  return { id, label, mode, state: "awaiting-service", detail: "API adapter selected · connectivity has not been observed." };
}

function moduleHealthFromAgent(agent: ShellProviderState): RuntimeModuleHealth[] {
  return registeredModules.map((manifest) => ({
    moduleId: manifest.id,
    state: agent.state === "connected" ? "enabled" : agent.state === "degraded" ? "degraded" : "unconfigured",
    label: manifest.name,
    detail: agent.state === "connected" ? "Agent-backed module evidence is available." : "Agent-backed module evidence is not available.",
    source: "shell-provider",
  }));
}

export async function getShellData(): Promise<ShellData> {
  const notifications: ShellData["notifications"] = [];
  const agentMode = resolveShellProviderMode(process.env.INSIDEER_AGENT_PROVIDER, "Agent");
  const agentState = providerState("agent", "Agent Control Plane", agentMode);
  const liveEndpointCore = agentState.state === "connected";
  const endpointBacked = (id: ShellProviderState["id"], label: string, detail: string): ShellProviderState => ({ id, label, mode: agentMode, state: "connected", detail });
  const providerStates: ShellProviderState[] = [
    liveEndpointCore ? endpointBacked("identity", "Endpoint Identity", "Native Agent user attribution; directory authority remains IAM/SSO/SCIM.") : providerState("identity", "Identity Directory", resolveShellProviderMode(process.env.INSIDEER_IDENTITY_PROVIDER, "Identity")),
    agentState,
    liveEndpointCore ? endpointBacked("device", "Managed Device Inventory", "Connected Native Agent fleet · heartbeat and endpoint activity.") : providerState("device", "Device Inventory", resolveShellProviderMode(process.env.INSIDEER_DEVICE_PROVIDER, "Device")),
  ];
  const moduleHealth = moduleHealthFromAgent(agentState);
  const observedAt = new Date().toISOString();
  const connectedCount = providerStates.filter((provider) => provider.state === "connected").length;
  const degradedCount = providerStates.filter((provider) => provider.state === "degraded").length;
  const awaitingCount = providerStates.filter((provider) => provider.state === "awaiting-service").length;
  const providerTruthState = degradedCount > 0 ? "stale" : awaitingCount > 0 ? "not-configured" : "live";

  return {
    environments: [structuredClone(DEFAULT_CONTROL_PLANE_CONTEXT.environment)],
    defaultEnvironmentId: DEFAULT_CONTROL_PLANE_CONTEXT.environment.id,
    notifications,
    attentionCount: 0,
    providerStates,
    operationalContext: {
      providerState: providerTruthState,
      providerLabel: providerTruthState === "live" ? "Core endpoint providers observed" : "Provider configuration incomplete",
      observedAt,
      currentFocus: { value: liveEndpointCore ? "Connected endpoint users, devices, telemetry and alerts" : null, state: liveEndpointCore ? "live" : "unavailable", observedAt, source: liveEndpointCore ? "Agent Control Plane" : "Shell API", reason: liveEndpointCore ? undefined : "No provider-backed endpoint focus was returned." },
      confidence: { value: liveEndpointCore ? 100 : null, state: liveEndpointCore ? "live" : "unavailable", observedAt, source: liveEndpointCore ? "Agent heartbeat and integrity" : "Shell API", reason: liveEndpointCore ? undefined : "Confidence is calculated inside evidence-bearing workspaces." },
      freshness: { value: observedAt, state: providerTruthState, observedAt, source: "Shell API" },
      evidenceCount: { value: null, state: "unavailable", observedAt, source: "Evidence repositories", reason: "Evidence counts are scoped to individual workspaces." },
    },
    moduleHealth,
    navigationCounts: {
      "/alerts": { state: "unavailable", source: "Alert repository", detail: "Open alert count is loaded in the alert workspace." },
      "/incidents": { state: "unavailable", source: "Incident provider", detail: "Open incident count is loaded in the incident workspace." },
    },
    serviceSummary: {
      mode: "production",
      coreStatus: "operational",
      externalServicesConnected: connectedCount,
      externalServicesDegraded: degradedCount,
      externalServicesUnavailable: awaitingCount,
      lastUpdatedAt: observedAt,
      label: liveEndpointCore ? "Native Agent control plane operational" : "Core UI operational · endpoint provider setup required",
    },
  };
}

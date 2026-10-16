import type { InsideerModuleManifest } from "@/platform/modules/types";

export const networkCenterManifest: InsideerModuleManifest = {
  id: "network-center",
  name: "Network Center",
  description: "Agent and Data Fabric network evidence, exposure, and investigation workspace.",
  version: "0.63.2",
  category: "network",
  trustedSource: "local-package",
  state: "enabled",
  routes: [
    {
      id: "network-home",
      path: "/network",
      label: "Network Center",
      description: "Observed endpoint network metadata and governed third-party network evidence.",
      permissions: ["network.view"],
      featureFlag: "networkModuleEnabled",
      requiredCapability: "network.workspace",
    },
  ],
  navigation: [
    {
      id: "network-navigation",
      routeId: "network-home",
      label: "Network",
      iconKey: "network",
      defaultGroup: "Observe",
      groupByPersona: {
        soc: "Investigate",
        it: "Fleet",
        security: "Security",
        grc: "Risk & assurance",
        executive: "Risk & assurance",
        helpdesk: "Fleet",
        employee: "My workspace",
      },
      priority: 40,
    },
  ],
  permissions: [
    { permission: "network.view", description: "View authorized network evidence." },
    { permission: "network.investigation.create", description: "Create a governed network investigation." },
  ],
  capabilities: [
    { id: "network.workspace", description: "Open the provider-neutral Network Center." },
    { id: "network.entity-extension", description: "Add network context to entity workspaces.", dependsOn: ["network.workspace"] },
  ],
  entityExtensions: [
    {
      id: "device-network",
      entityType: "device",
      label: "Network",
      route: "network",
      requiredCapability: "network.entity-extension",
      permissions: ["network.view"],
      priority: 50,
    },
    {
      id: "incident-network",
      entityType: "incident",
      label: "Network evidence",
      route: "network",
      requiredCapability: "network.entity-extension",
      permissions: ["network.evidence.view"],
      priority: 60,
    },
  ],
  commands: [
    {
      id: "open-network-center",
      label: "Open Network Center",
      description: "Inspect network evidence and provider health.",
      route: "/network",
      permissions: ["network.view"],
      requiredCapability: "network.workspace",
    },
  ],
  searchProviders: [
    { id: "network-evidence-search", entityTypes: ["connection", "domain", "sensor"], requiredCapability: "network.workspace" },
  ],
  dashboardWidgets: [
    { id: "network-provider-health", label: "Network provider health", requiredCapability: "network.workspace", personas: ["soc", "it", "security"] },
  ],
  settingsPages: [
    { id: "network-integrations", label: "Network integrations", route: "/integrations", permissions: ["integrations.view"] },
  ],
  eventSubscriptions: [
    { event: "agent.health.changed", purpose: "Refresh network evidence posture from the Agent control plane." },
  ],
  healthProvider: { providerId: "agent" },
};

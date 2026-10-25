import type { InsideerModuleManifest } from "@/platform/modules/types";

export const rulesPolicyCenterManifest: InsideerModuleManifest = {
  id: "rules-policy-center",
  name: "Rules and Policy Center",
  description: "Policy configuration, conflict review, governed approval, delivery and acknowledgement evidence.",
  version: "0.63.2",
  category: "rules",
  trustedSource: "local-package",
  state: "enabled",
  routes: [
    {
      id: "policy-home",
      path: "/policies",
      label: "Rules and Policies",
      description: "Configure policies with governed Agent delivery and acknowledgement truth.",
      permissions: ["policies.view"],
      requiredCapability: "policy.configuration",
    },
  ],
  navigation: [
    {
      id: "policy-navigation",
      routeId: "policy-home",
      label: "Rules & Policies",
      iconKey: "rules",
      defaultGroup: "Control",
      groupByPersona: {
        soc: "Control",
        it: "Control",
        security: "Security",
        grc: "Risk & assurance",
        executive: "Risk & assurance",
        helpdesk: "Support",
        employee: "My workspace",
      },
      priority: 40,
    },
  ],
  permissions: [
    { permission: "policies.view", description: "View policies, versions, conflicts, and evidence." },
    { permission: "policies.manage", description: "Prepare governed policy changes." },
  ],
  capabilities: [
    { id: "policy.configuration", description: "Configure versioned policy definitions." },
    { id: "policy.simulation", description: "Request explainable policy simulations.", dependsOn: ["policy.configuration"] },
  ],
  entityExtensions: [
    {
      id: "device-policy",
      entityType: "device",
      label: "Policies",
      route: "policies",
      requiredCapability: "policy.configuration",
      permissions: ["policies.view"],
      priority: 70,
    },
    {
      id: "user-policy",
      entityType: "user",
      label: "Policies",
      route: "policies",
      requiredCapability: "policy.configuration",
      permissions: ["policies.view"],
      priority: 70,
    },
  ],
  commands: [
    {
      id: "open-rules-policy-center",
      label: "Open Rules and Policies",
      description: "Review rules, conflicts, simulations, approvals, and versions.",
      route: "/policies",
      permissions: ["policies.view"],
      requiredCapability: "policy.configuration",
    },
  ],
  searchProviders: [
    { id: "policy-search", entityTypes: ["policy", "rule", "exception"], requiredCapability: "policy.configuration" },
  ],
  dashboardWidgets: [
    { id: "policy-conflict-summary", label: "Policy conflicts", requiredCapability: "policy.configuration", personas: ["it", "security", "grc"] },
  ],
  settingsPages: [
    { id: "policy-engine", label: "Policy integrations", route: "/policies", permissions: ["policies.view"] },
  ],
  eventSubscriptions: [
    { event: "agent.policy.changed", purpose: "Refresh policy delivery and acknowledgement posture from the Agent control plane." },
  ],
  healthProvider: { providerId: "agent" },
};

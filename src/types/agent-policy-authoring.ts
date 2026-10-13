import type { AgentPolicyDocument } from "@/types/agent-control-plane";

/** Editable policy surface accepted by the Dashboard policy-authoring workflow. */
export type EditableAgentPolicy = Pick<
  AgentPolicyDocument,
  "risk" | "capabilities" | "privacy" | "performance" | "deviceControls" | "dashboardControls" | "aiGovernance" | "sensitiveDataGuard" | "endpointOperations"
>;

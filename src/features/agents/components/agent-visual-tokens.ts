import type {
  AgentCommandState,
  AgentIntegrityState,
  AgentRuntimeTruthState,
  AgentSensorState,
} from "@/types/agent-control-plane";
import type { AgentFleetStatus } from "@/types/agent-management";

export type AgentBadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

export const agentStatusTone: Record<AgentFleetStatus, AgentBadgeTone> = {
  healthy: "success", attention: "warning", offline: "danger", outdated: "warning",
  enrolling: "info", unenrolled: "neutral",
};

export const agentSensorTone: Record<AgentSensorState, AgentBadgeTone> = {
  active: "success", starting: "info", degraded: "warning", error: "danger", disabled: "neutral", not_supported: "neutral",
};

export const agentCommandTone: Record<AgentCommandState, AgentBadgeTone> = {
  draft: "neutral", approval_pending: "warning", approved: "info", queued: "info",
  delivered: "info", acknowledged: "info", running: "warning", verifying: "warning",
  completed: "success", failed: "danger", rolled_back: "neutral", cancelled: "neutral", expired: "neutral",
};

export const agentIntegrityTone: Record<AgentIntegrityState, AgentBadgeTone> = {
  verified: "success", warning: "warning", failed: "danger", unknown: "neutral",
};

export const agentTruthTone: Record<AgentRuntimeTruthState, AgentBadgeTone> = {
  provider_observed: "success", simulated: "info", delayed: "warning", partial: "warning",
};

export type AgentP0CheckState = "pass" | "warning" | "pending" | "fail";

export type AgentP0Check = {
  id: string;
  label: string;
  state: AgentP0CheckState;
  detail: string;
  observedAt?: string;
};

export type AgentP0CommandEvidence = {
  contractTypes: number;
  liveTerminalTypes: string[];
  liveVerifiedResults: number;
  safeRoundTripObserved: boolean;
  highImpactAutoExerciseDisabled: true;
};

export type AgentP0ReconnectEvidence = {
  currentQueueDepth: number;
  maximumObservedQueueDepth: number;
  backlogDrainObserved: boolean;
  reconnectGapObserved: boolean;
  largestHeartbeatGapSeconds: number;
};

export type AgentP0Readiness = {
  agentId: string;
  deviceId: string;
  version: string;
  overall: "ready" | "partial" | "blocked";
  generatedAt: string;
  checks: AgentP0Check[];
  commandEvidence: AgentP0CommandEvidence;
  reconnectEvidence: AgentP0ReconnectEvidence;
};

import type { ActorReference } from "@/types/decision-control-plane/core";
import type { DecisionVerification } from "@/types/decision-control-plane/decision";

export type AnalystNote = {
  id: string;
  decisionId: string;
  author: ActorReference;
  content: string;
  mentions: ActorReference[];
  createdAt: string;
  updatedAt?: string;
  auditReference: string;
  visibility: "team" | "restricted";
  version: number;
};

export type CreateAnalystNoteInput = {
  content: string;
  mentionIds?: string[];
  visibility: AnalystNote["visibility"];
};

export type UpdateAnalystNoteInput = Partial<Pick<CreateAnalystNoteInput, "content" | "visibility">>;

export type OperationalJob = {
  id: string;
  requestId: string;
  provider: string;
  state: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "rolled_back";
  progress: number;
  startedAt?: string;
  completedAt?: string;
  verificationState: DecisionVerification["state"];
  auditReference: string;
};


import type { EntityScope } from "@/types/tenancy";

export type AgentAuthorityReceiptRecord = EntityScope & {
  id: string;
  agentId: string;
  receiptType: "heartbeat" | "policy";
  protocol: "authority-bound-v2" | "policy-authority-bound-v1";
  subjectId: string;
  correlationId?: string;
  authorityVersion: "1.4";
  authorityBundleSha256: string;
  payloadSha256?: string;
  audienceDeviceId: string;
  issuedAt: string;
  expiresAt: string;
  record: Record<string, unknown>;
};

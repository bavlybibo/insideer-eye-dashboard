import type { EntityScope } from "@/types/tenancy";

export type NetworkDomainClassification =
  | "observed" | "suspicious" | "under_review" | "confirmed_malicious" | "allowed" | "blocked" | "false_positive";

export type NetworkDomain = EntityScope & {
  id: string;
  domain: string;
  classification: NetworkDomainClassification;
  reputationSource: string;
  reputationConfidence: number;
  firstSeen: string;
  lastSeen: string;
  queryCount: number;
  sourceCount: number;
  failedResolutionRate: number;
  tld: string;
  possibleTunneling: boolean;
  relatedDeviceIds: string[];
  relatedUserIds: string[];
  reasons: string[];
};

export type NetworkSensorStatus =
  | "connected" | "degraded" | "offline" | "not_configured" | "authentication_failed" | "permission_missing" | "rate_limited";

export type NetworkSensor = EntityScope & {
  id: string;
  name: string;
  provider: "zeek" | "suricata" | "firewall" | "dns" | "cloud" | "agent" | "siem";
  providerLabel: string;
  status: NetworkSensorStatus;
  coverage: number;
  lastEventAt?: string;
  lastSyncAt?: string;
  eventRate?: number;
  errorCount: number;
  freshnessSeconds?: number;
  connectedSegments: number;
  integrationHealth: number;
};

export type NetworkActivity = EntityScope & {
  id: string;
  actor: string;
  action: string;
  entity: string;
  occurredAt: string;
  result: "success" | "pending" | "failed";
  auditReference: string;
};

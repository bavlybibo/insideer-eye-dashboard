import type { Permission } from "@/types/auth";
import type { EntityScope } from "@/types/tenancy";

export const SERVICE_ACCOUNT_ALLOWED_PERMISSIONS = [
  "dashboard.view","devices.view","agents.view","agents.release.view","agents.backend_readiness.view",
  "agents.command.view","users.view","applications.view","network.view","network.connection.view",
  "network.evidence.view","network.export","assets.view","risk.view","incidents.view","policies.view",
  "compliance.view","vulnerabilities.view","analytics.view","organization.view","integrations.view","access.view",
  "audit.view","soc.view","detections.view","hunting.view","hunting.export","remediation.view","privilege.view",
  "evidence.export",
] as const satisfies readonly Permission[];

export type ServiceAccountPermission = (typeof SERVICE_ACCOUNT_ALLOWED_PERMISSIONS)[number];

export type ApiServiceAccount = EntityScope & {
  id: string;
  name: string;
  description: string;
  state: "active" | "disabled";
  permissions: ServiceAccountPermission[];
  ownerId: string;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ApiServiceAccountCredential = EntityScope & {
  id: string;
  serviceAccountId: string;
  keyId: string;
  secretPrefix: string;
  issuedAt: string;
  expiresAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
  rotatedFromId?: string;
  createdBy: string;
};

export type RestoreAuthorization = EntityScope & {
  id: string;
  backupSha256: string;
  targetDatabase: string;
  state: "requested" | "approved" | "rejected" | "used" | "expired";
  requestedBy: string;
  requestReason: string;
  requestedAt: string;
  approvedBy?: string;
  approvalReason?: string;
  approvedAt?: string;
  expiresAt: string;
  usedAt?: string;
};

export type RetentionDataClass =
  | "telemetry" | "agent_health" | "integration_events" | "hunting_runs"
  | "detection_runs" | "support_messages" | "visual_evidence" | "security_audit";

export type RetentionPolicy = EntityScope & {
  id: string;
  dataClass: RetentionDataClass;
  retentionDays: number;
  action: "retain" | "delete";
  state: "enabled" | "disabled";
  ownerId: string;
  reason: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type LegalHold = EntityScope & {
  id: string;
  name: string;
  dataClass: "all" | RetentionDataClass;
  reason: string;
  externalReference?: string;
  state: "active" | "released";
  createdBy: string;
  createdAt: string;
  expiresAt?: string;
  releasedBy?: string;
  releasedAt?: string;
  releaseReason?: string;
};

import "server-only";

import { DEFAULT_TESTED_AGENT_VERSION } from "@/lib/agents/config";
import type { StoredAgentEnrollment } from "@/types/agent-control-plane";
import type { EntityScope } from "@/types/tenancy";

export function createAgentControlPlaneId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function scopeMatches(
  record: Pick<EntityScope, "tenantId" | "organizationId" | "environmentId">,
  scope: EntityScope,
) {
  return (
    record.tenantId === scope.tenantId &&
    record.organizationId === scope.organizationId &&
    record.environmentId === scope.environmentId
  );
}

export function publicAgentEnrollment(record: StoredAgentEnrollment) {
  return {
    id: record.id,
    tenantId: record.tenantId,
    organizationId: record.organizationId,
    environmentId: record.environmentId,
    hostname: record.hostname,
    os: record.os,
    architecture: record.architecture,
    channel: record.channel,
    state: record.state,
    requestedBy: record.requestedBy,
    requestedAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastTransitionAt: record.lastTransitionAt,
    department: record.departmentName,
    site: record.siteName,
    policy: record.policyId,
    deploymentMethod: record.enrollmentMethod,
    auditReference: record.auditReference,
    tokenPrefix: record.tokenPrefix,
    rawTokenAvailable: false,
    failureReason: record.failedAt ? "Enrollment failed." : undefined,
  };
}

export function agentControlPlaneBaseUrl() {
  return process.env.INSIDEER_EYE_PUBLIC_BASE_URL ?? "http://127.0.0.1:3000";
}

export function createBootstrapCommand(contract: { id: string; os: StoredAgentEnrollment["os"] }) {
  if (contract.os === "windows") {
    const enrollmentId = contract.id.replaceAll("'", "''");
    if (process.env.AGENT_PILOT_ROSTER !== undefined) {
      return `.\\Pilot.ps1 -Action Install -EnrollmentId '${enrollmentId}'`;
    }
    const baseUrl = agentControlPlaneBaseUrl().replaceAll("'", "''");
    return `$token = Read-Host 'One-time enrollment token' -AsSecureString; & "$env:ProgramFiles\\INSIDEER EYE\\Agent\\ENROLL-WINDOWS-AGENT.ps1" -EnrollmentId '${enrollmentId}' -EnrollmentToken $token -BaseUrl '${baseUrl}' -RequireAuthenticode`;
  }
  if (contract.os === "linux") {
    const enrollmentId = contract.id.replaceAll("'", "'\"'\"'");
    return `insideer-eye-linux-agent --config /absolute/path/to/config.json enroll --enrollment-id '${enrollmentId}'`;
  }
  return `Native Endpoint Agent ${DEFAULT_TESTED_AGENT_VERSION} is the current tested Windows endpoint generation. Enrollment ID: ${contract.id}`;
}

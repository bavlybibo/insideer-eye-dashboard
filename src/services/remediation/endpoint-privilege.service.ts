import "server-only";

import type { Sql } from "postgres";

import { getPostgresClient, getPostgresSchedulerClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { remediationProviderConfigured, providerIdentityAllowsScope, type RemediationProviderIdentity } from "@/services/remediation/provider-auth";
import { DbLeaseCoordinator } from "@/repositories/postgres-insider-risk/db-lease-coordinator";
import { recordRemediationActivity, remediationId } from "@/services/remediation/shared";
import type {
  EndpointPrivilegePolicy,
  EndpointPrivilegeRequest,
  EndpointPrivilegeWorkspace,
  PrivilegeApprovalMode,
  PrivilegeTargetKind,
} from "@/types/remediation";
import type { EntityScope } from "@/types/tenancy";

export async function getEndpointPrivilegeWorkspace(scope: EntityScope): Promise<EndpointPrivilegeWorkspace> {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const policyRows = await tx<{ record: EndpointPrivilegePolicy }[]>`
      select record from endpoint_privilege_policies order by updated_at desc limit 200
    `;
    const requestRows = await tx<{ record: EndpointPrivilegeRequest }[]>`
      select record from endpoint_privilege_requests order by requested_at desc limit 300
    `;
    const policies = policyRows.map((row) => row.record);
    const requests = requestRows.map((row) => row.record);
    const available = remediationProviderConfigured();
    return {
      generatedAt: new Date().toISOString(),
      enforcementCapability: {
        available,
        detail: available
          ? "A trusted endpoint privilege adapter is configured. Approved requests can be claimed as bounded policy work."
          : "Policy authoring and approvals are available, but endpoint enforcement remains provider-pending. Permanent local-admin membership is never granted by this workflow.",
      },
      policies,
      requests,
      summary: {
        enabledPolicies: policies.filter((policy) => policy.state === "enabled").length,
        pendingRequests: requests.filter((request) => request.state === "requested" || request.providerState === "provider_pending").length,
        activeElevations: requests.filter((request) => request.state === "active").length,
        failedRequests: requests.filter((request) => request.state === "failed").length,
      },
    };
  });
}

export async function createEndpointPrivilegePolicy(scope: EntityScope, actorId: string, input: {
  name: string;
  description: string;
  approvalMode: PrivilegeApprovalMode;
  targetKind: PrivilegeTargetKind;
  targetValue: string;
  maximumDurationMinutes: number;
  requireReason: boolean;
  allowChildProcessInheritance: boolean;
}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const now = new Date().toISOString();
    const policy: EndpointPrivilegePolicy = {
      ...scope,
      id: remediationId("jitpolicy"),
      name: input.name,
      description: input.description,
      state: "enabled",
      approvalMode: input.approvalMode,
      targetKind: input.targetKind,
      targetValue: input.targetValue,
      maximumDurationMinutes: input.maximumDurationMinutes,
      requireReason: input.requireReason,
      allowChildProcessInheritance: input.allowChildProcessInheritance,
      ownerId: actorId,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    await tx`
      insert into endpoint_privilege_policies (
        id, tenant_id, organization_id, environment_id, name, state, approval_mode, target_kind,
        target_value, maximum_duration_minutes, owner_id, version, created_at, updated_at, record
      ) values (
        ${policy.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${policy.name},
        ${policy.state}, ${policy.approvalMode}, ${policy.targetKind}, ${policy.targetValue},
        ${policy.maximumDurationMinutes}, ${actorId}, 1, ${now}, ${now}, ${tx.json(policy)}
      )
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "privilege_policy", resourceId: policy.id, eventType: "privilege.policy.created", actorId,
      what: `Bounded ${policy.targetKind} elevation policy enabled.`,
      why: policy.description || "Provide least-privilege application elevation without permanent local administrator membership.",
      evidence: { approvalMode: policy.approvalMode, maximumDurationMinutes: policy.maximumDurationMinutes, childProcessInheritance: policy.allowChildProcessInheritance },
    });
    return policy;
  });
}

async function queuePrivilegeProviderWork(tx: Sql, request: EndpointPrivilegeRequest) {
  await tx`
    insert into remediation_provider_queue_index (
      id, work_kind, resource_id, tenant_id, organization_id, environment_id, state,
      available_at, lease_expires_at, created_at, updated_at
    ) values (
      ${remediationId("providerq")}, 'privilege', ${request.id}, ${request.tenantId}, ${request.organizationId},
      ${request.environmentId}, 'queued', now(), null, now(), now()
    ) on conflict (work_kind, resource_id) do update set state='queued', available_at=now(),
      lease_owner_id=null, lease_token=null, lease_expires_at=null, updated_at=now()
  `;
}

export async function createEndpointPrivilegeRequest(scope: EntityScope, actorId: string, input: {
  policyId: string;
  agentId: string;
  reason: string;
  requestedDurationMinutes: number;
}) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const policyRows = await tx<{ record: EndpointPrivilegePolicy }[]>`select record from endpoint_privilege_policies where id=${input.policyId} and state='enabled' limit 1`;
    const policy = policyRows[0]?.record;
    if (!policy) throw new Error("Enabled endpoint privilege policy was not found.");
    if (input.requestedDurationMinutes > policy.maximumDurationMinutes) throw new Error("Requested elevation duration exceeds the policy maximum.");
    const agentRows = await tx<{ device_id: string }[]>`
      select device_id from managed_agents where tenant_id=${scope.tenantId} and organization_id=${scope.organizationId}
        and environment_id=${scope.environmentId} and id=${input.agentId} limit 1
    `;
    const agent = agentRows[0];
    if (!agent) throw new Error("Managed endpoint was not found in this scope.");
    const now = new Date();
    const autoApproved = policy.approvalMode === "policy_approved";
    const request: EndpointPrivilegeRequest = {
      ...scope,
      id: remediationId("jitrequest"),
      policyId: policy.id,
      agentId: input.agentId,
      deviceId: agent.device_id,
      requestedBy: actorId,
      reason: input.reason,
      requestedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + input.requestedDurationMinutes * 60_000).toISOString(),
      state: autoApproved ? "approved" : "requested",
      approvedBy: autoApproved ? "system:jit-policy" : undefined,
      approvedAt: autoApproved ? now.toISOString() : undefined,
      providerState: autoApproved ? "provider_pending" : "policy_only",
    };
    await tx`
      insert into endpoint_privilege_requests (
        id, tenant_id, organization_id, environment_id, policy_id, agent_id, device_id, requested_by,
        reason, requested_at, expires_at, state, approved_by, approved_at, provider_state, record
      ) values (
        ${request.id}, ${scope.tenantId}, ${scope.organizationId}, ${scope.environmentId}, ${request.policyId},
        ${request.agentId}, ${request.deviceId}, ${request.requestedBy}, ${request.reason}, ${request.requestedAt},
        ${request.expiresAt}, ${request.state}, ${request.approvedBy ?? null}, ${request.approvedAt ?? null},
        ${request.providerState}, ${tx.json(request)}
      )
    `;
    if (autoApproved) await queuePrivilegeProviderWork(tx, request);
    await recordRemediationActivity(tx, scope, {
      resourceType: "privilege_request", resourceId: request.id, eventType: autoApproved ? "privilege.request.policy_approved" : "privilege.request.created", actorId,
      what: `${input.requestedDurationMinutes}-minute JIT elevation requested for ${input.agentId}.`, why: input.reason,
      evidence: { policyId: policy.id, targetKind: policy.targetKind, approvalMode: policy.approvalMode, providerConfigured: remediationProviderConfigured() },
    });
    return request;
  });
}

export async function actOnEndpointPrivilegeRequest(scope: EntityScope, actorId: string, requestId: string, action: "approve" | "deny" | "complete", reason: string) {
  const sql = getPostgresClient();
  return withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: EndpointPrivilegeRequest }[]>`select record from endpoint_privilege_requests where id=${requestId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Endpoint privilege request was not found.");
    const now = new Date();
    if (new Date(current.expiresAt).getTime() <= now.getTime() && !["completed", "failed", "denied"].includes(current.state)) {
      const expired = { ...current, state: "expired" as const };
      await tx`update endpoint_privilege_requests set state='expired', record=${tx.json(expired)} where id=${requestId}`;
      throw new Error("The JIT request expired before this action was applied.");
    }
    let next: EndpointPrivilegeRequest;
    if (action === "approve") {
      if (current.state !== "requested") throw new Error("Only a pending JIT request can be approved.");
      next = { ...current, state: "approved", approvedBy: actorId, approvedAt: now.toISOString(), providerState: "provider_pending" };
      await queuePrivilegeProviderWork(tx, next);
    } else if (action === "deny") {
      if (current.state !== "requested") throw new Error("Only a pending JIT request can be denied.");
      next = { ...current, state: "denied", approvedBy: actorId, approvedAt: now.toISOString(), providerState: "policy_only" };
    } else {
      if (current.state !== "active") throw new Error("Only an active elevation can be completed explicitly.");
      next = { ...current, state: "completed" };
    }
    await tx`
      update endpoint_privilege_requests set state=${next.state}, approved_by=${next.approvedBy ?? null},
        approved_at=${next.approvedAt ?? null}, provider_state=${next.providerState}, record=${tx.json(next)} where id=${requestId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "privilege_request", resourceId: requestId, eventType: `privilege.request.${action}`, actorId,
      what: `JIT request ${action} action recorded.`, why: reason,
      evidence: { previousState: current.state, nextState: next.state, providerState: next.providerState },
    });
    return next;
  });
}

export async function applyPrivilegeProviderReceipt(identity: RemediationProviderIdentity, input: {
  workId: string;
  leaseToken: string;
  requestId: string;
  state: "active" | "completed" | "failed";
  providerReference?: string;
  errorDetail?: string;
  observedAt: string;
}) {
  const routingSql = getPostgresSchedulerClient();
  const sql = getPostgresClient();
  const indexRows = await routingSql<{ tenant_id: string; organization_id: string; environment_id: string }[]>`
    select tenant_id, organization_id, environment_id from remediation_provider_queue_index
    where id=${input.workId} and work_kind='privilege' and resource_id=${input.requestId}
      and state='claimed' and lease_owner_id=${identity.providerId} and lease_token=${input.leaseToken}
      and lease_expires_at > now()
    limit 1
  `;
  const index = indexRows[0];
  if (!index) throw new Error("Privilege provider work item was not found.");
  const scope = { tenantId: index.tenant_id, organizationId: index.organization_id, environmentId: index.environment_id };
  if (!providerIdentityAllowsScope(identity, scope, "privilege")) throw new Error("Provider identity is not authorized for this privilege scope.");
  const next = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: EndpointPrivilegeRequest }[]>`select record from endpoint_privilege_requests where id=${input.requestId} for update`;
    const current = rows[0]?.record;
    if (!current) throw new Error("Endpoint privilege request was not found.");
    if (!current.approvedAt) throw new Error("Provider cannot enforce an unapproved JIT request.");
    const state = input.state;
    const updated: EndpointPrivilegeRequest = {
      ...current,
      state,
      providerState: state === "failed" ? "failed" : "enforced",
      providerReference: input.providerReference,
    };
    await tx`
      update endpoint_privilege_requests set state=${state}, provider_state=${updated.providerState},
        provider_reference=${input.providerReference ?? null}, record=${tx.json(updated)} where id=${input.requestId}
    `;
    await recordRemediationActivity(tx, scope, {
      resourceType: "privilege_request", resourceId: input.requestId, eventType: `provider.privilege.${state}`,
      actorId: "system:remediation-provider", what: `Endpoint provider reported JIT ${state}.`,
      why: input.errorDetail ?? "Trusted provider execution receipt received.",
      evidence: { providerReference: input.providerReference ?? null }, occurredAt: input.observedAt,
    });
    return updated;
  });
  const completed = await new DbLeaseCoordinator(routingSql).completeRemediationProvider(input.workId, identity.providerId, input.leaseToken);
  if (!completed.length) throw new Error("Privilege provider lease was lost before receipt completion.");
  return next;
}

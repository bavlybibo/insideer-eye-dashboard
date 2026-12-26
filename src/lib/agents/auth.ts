import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { getAgentControlPlaneConfig } from "@/lib/agents/config";
import { parseAgentCredential, verifyOpaqueSecret } from "@/lib/agents/secrets";
import { checkAgentRateLimit } from "@/lib/agents/rate-guard";
import { trustedClientAddress } from "@/lib/security/client-address";
import { authenticateAgentDevicePeer } from "@/lib/agents/device-identity";
import type { AgentIdentity, StoredAgentCredential } from "@/types/agent-control-plane";
import type { SecurityAuditEvent } from "@/types/insider-risk";

export type AgentAuthenticationResult =
  | { ok: true; identity: AgentIdentity }
  | { ok: false; status: number; code: string; message: string };

async function auditAuthenticationFailure(
  credential: StoredAgentCredential,
  type: "agent.credential.invalid" | "agent.scope_mismatch",
  request: Request,
  details: Record<string, string | boolean | null>,
) {
  const event: SecurityAuditEvent = {
    tenantId: credential.tenantId,
    organizationId: credential.organizationId,
    environmentId: credential.environmentId,
    id: `audit_agent_${crypto.randomUUID()}`,
    type,
    actorId: credential.agentId,
    actorType: "collector",
    targetId: credential.agentId,
    correlationId: request.headers.get("x-correlation-id") ?? crypto.randomUUID(),
    outcome: "failure",
    occurredAt: new Date().toISOString(),
    details,
  };
  await getAgentControlPlaneRepository().createAuditEvent(event);
}

function bearerToken(request: Request) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length).trim();
}

export async function authenticateAgent(request: Request): Promise<AgentAuthenticationResult> {
  const requestGuard = checkAgentRateLimit(`agent-auth:${trustedClientAddress(request)}`, {
    windowMs: 60_000,
    maximum: 180,
  });
  if (!requestGuard.ok)
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      message: "Agent authentication is temporarily rate limited.",
    };

  const config = getAgentControlPlaneConfig();
  if (config.authMode === "mtls-proxy") {
    return authenticateAgentDevicePeer(request);
  }
  if (process.env.AGENT_PILOT_ROSTER !== undefined || config.authMode !== "legacy-bearer") {
    return {
      ok: false,
      status: 503,
      code: "AGENT_AUTH_MODE_INVALID",
      message: "Agent authentication mode is not supported.",
    };
  }

  const token = bearerToken(request);
  if (!token) {
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_INVALID", message: "Agent credential is required." };
  }
  const parsed = parseAgentCredential(token);
  if (!parsed) {
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_INVALID", message: "Agent credential is invalid." };
  }

  const repository = getAgentControlPlaneRepository();
  const credential = await repository.findCredentialByKeyId(parsed.keyId);
  if (!credential) {
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_INVALID", message: "Agent credential is invalid." };
  }
  if (!verifyOpaqueSecret(parsed.secret, credential.secretHash)) {
    await auditAuthenticationFailure(credential, "agent.credential.invalid", request, {
      keyId: credential.keyId,
      secretLogged: false,
    });
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_INVALID", message: "Agent credential is invalid." };
  }
  const now = new Date();
  if (credential.revokedAt) {
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_REVOKED", message: "Agent credential was revoked." };
  }
  if (!Number.isFinite(Date.parse(credential.expiresAt)) || new Date(credential.expiresAt) <= now) {
    return { ok: false, status: 401, code: "AGENT_CREDENTIAL_EXPIRED", message: "Agent credential expired." };
  }

  const agent = await repository.getAgentById(credential.agentId);
  if (!agent || !agent.enabled) {
    return { ok: false, status: 403, code: "AGENT_NOT_FOUND", message: "Agent is unavailable." };
  }
  const claimedAgentId = request.headers.get("x-agent-id");
  if (claimedAgentId && claimedAgentId !== agent.id) {
    await auditAuthenticationFailure(credential, "agent.scope_mismatch", request, {
      claimedAgentId,
      authenticatedAgentId: agent.id,
    });
    return {
      ok: false,
      status: 403,
      code: "SCOPE_MISMATCH",
      message: "Agent identity header does not match the authenticated credential.",
    };
  }

  for (const [header, expected] of [
    ["x-agent-device-id", agent.deviceId],
    ["x-agent-tenant-id", credential.tenantId],
    ["x-agent-organization-id", credential.organizationId],
    ["x-agent-environment-id", credential.environmentId],
  ]) {
    const claim = request.headers.get(header);
    if (claim !== null && claim !== expected) {
      await auditAuthenticationFailure(credential, "agent.scope_mismatch", request, { mismatchedHeader: header });
      return {
        ok: false,
        status: 403,
        code: "SCOPE_MISMATCH",
        message: "Agent scope header does not match the authenticated credential.",
      };
    }
  }

  // Authentication records usage only. Issued expiry remains authoritative on
  // both peers; there is no acknowledged, persisted renewal protocol yet.
  const active = await repository.updateCredentialUsage(credential.id, now.toISOString());
  if (!active)
    return {
      ok: false,
      status: 401,
      code: "AGENT_CREDENTIAL_INACTIVE",
      message: "Agent credential is no longer active.",
    };

  return {
    ok: true,
    identity: {
      agentId: agent.id,
      credentialId: credential.id,
      keyId: credential.keyId,
      deviceId: agent.deviceId,
      tenantId: credential.tenantId,
      organizationId: credential.organizationId,
      environmentId: credential.environmentId,
      status: agent.enabled ? "enabled" : "disabled",
      providerMode: repository.providerMode,
    },
  };
}

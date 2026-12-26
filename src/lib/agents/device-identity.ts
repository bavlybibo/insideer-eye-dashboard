import "server-only";

import { getAgentControlPlaneRepository } from "@/repositories/agent-control-plane.repository.factory";
import { approvedWindowsHost, monitoringPilot } from "@/lib/agents/monitoring-pilot";
import { trustedProxyHeaders } from "@/lib/security/trusted-proxy";
import { evaluateDeviceCredential, extractTrustedMtlsPeer } from "@/lib/agents/device-identity-core";
import type { AgentIdentity } from "@/types/agent-control-plane";

export type DeviceAuthenticationResult =
  | { ok: true; identity: AgentIdentity; authMode: "mtls-proxy" }
  | { ok: false; status: number; code: string; message: string };

export async function authenticateAgentDevicePeer(request: Request): Promise<DeviceAuthenticationResult> {
  const peer = extractTrustedMtlsPeer(request.headers, trustedProxyHeaders(request.headers));
  if (!peer) {
    return { ok: false, status: 401, code: "AGENT_MTLS_IDENTITY_REQUIRED", message: "A trusted mTLS device identity is required." };
  }

  const repository = getAgentControlPlaneRepository();
  const credential = await repository.findDeviceCredentialByFingerprint(peer.fingerprintSha256);
  if (!credential) {
    return { ok: false, status: 401, code: "AGENT_MTLS_IDENTITY_UNKNOWN", message: "The mTLS device identity is not enrolled." };
  }

  const claimedDeviceId = request.headers.get("x-agent-device-id")?.trim() || undefined;
  const claimedTenantId = request.headers.get("x-agent-tenant-id")?.trim() || undefined;
  const claimedEnvironmentId = request.headers.get("x-agent-environment-id")?.trim() || undefined;
  const evaluation = evaluateDeviceCredential(credential, {
    deviceId: claimedDeviceId,
    tenantId: claimedTenantId,
    environmentId: claimedEnvironmentId,
    certificateSerial: peer.certificateSerial,
  });
  if (!evaluation.ok) {
    return { ok: false, status: evaluation.code === "REVOKED" || evaluation.code === "EXPIRED" || evaluation.code === "ROTATED" ? 401 : 403, code: `AGENT_MTLS_${evaluation.code}`, message: "The mTLS device identity is not authorized for this Agent request." };
  }

  const agent = await repository.getAgentById(credential.agentId);
  if (!agent || !agent.enabled || agent.deviceId !== credential.deviceId) {
    return { ok: false, status: 403, code: "AGENT_MTLS_DEVICE_BINDING_INVALID", message: "The mTLS identity is not bound to an enabled Agent device." };
  }
  if (agent.tenantId !== credential.tenantId || agent.organizationId !== credential.organizationId || agent.environmentId !== credential.environmentId) {
    return { ok: false, status: 403, code: "AGENT_MTLS_SCOPE_MISMATCH", message: "The mTLS identity scope does not match the enrolled Agent." };
  }

  if (monitoringPilot() && approvedWindowsHost(process.env.AGENT_PILOT_ROSTER ?? "", peer.fingerprintSha256) !== agent.hostname.toLowerCase()) {
    return { ok: false, status: 403, code: "PILOT_DEVICE_DENIED", message: "Endpoint is outside the active monitoring roster." };
  }

  await repository.updateDeviceCredentialUsage(credential.id);
  return {
    ok: true,
    authMode: "mtls-proxy",
    identity: {
      agentId: agent.id,
      credentialId: credential.id,
      keyId: `cert:${peer.fingerprintSha256.slice(0, 16)}`,
      deviceId: agent.deviceId,
      tenantId: credential.tenantId,
      organizationId: credential.organizationId,
      environmentId: credential.environmentId,
      status: "enabled",
      providerMode: repository.providerMode,
    },
  };
}

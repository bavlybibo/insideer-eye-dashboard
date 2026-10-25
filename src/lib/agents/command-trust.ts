import "server-only";

import { createPrivateKey, randomBytes, sign } from "node:crypto";

import type { AgentCommand, AgentCommandTrustEnvelope, TechnicianAccessView, TechnicianTrustEnvelope } from "@/types/agent-control-plane";

function normalizeTimestamp(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Command timestamp is invalid.");
  return parsed.toISOString();
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, sortJson(child)]),
    );
  }
  return value;
}

function canonicalPayload(command: AgentCommand, trust: Omit<AgentCommandTrustEnvelope, "signature">) {
  const payload: Record<string, unknown> = {
    algorithm: trust.algorithm,
    audienceDeviceId: trust.audienceDeviceId,
    commandId: command.id,
    commandType: command.commandType,
    createdAt: normalizeTimestamp(command.createdAt),
    expiresAt: normalizeTimestamp(command.expiresAt),
    issuedAt: normalizeTimestamp(trust.issuedAt),
    keyId: trust.keyId,
    nonce: trust.nonce,
    parameters: command.parameters,
    reason: command.reason,
    version: command.version,
  };
  if (command.approval) payload.approval = command.approval;
  return Buffer.from(JSON.stringify(sortJson(payload)), "utf8");
}

export function commandSigningPosture() {
  const keyId = process.env.AGENT_COMMAND_SIGNING_KEY_ID?.trim();
  const privateKey = process.env.AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64?.trim();
  return {
    configured: Boolean(keyId && privateKey),
    keyId: keyId || undefined,
    algorithm: "ed25519" as const,
    trustRootProvisioning: "out_of_band_agent_config" as const,
  };
}

export function signAgentCommand(command: AgentCommand, audienceDeviceId: string): AgentCommand {
  const posture = commandSigningPosture();
  const encodedPrivateKey = process.env.AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64?.trim();
  if (!posture.configured || !posture.keyId || !encodedPrivateKey) return command;

  const unsigned: Omit<AgentCommandTrustEnvelope, "signature"> = {
    algorithm: "ed25519",
    keyId: posture.keyId,
    nonce: randomBytes(24).toString("base64url"),
    audienceDeviceId,
    issuedAt: new Date().toISOString(),
  };
  const key = createPrivateKey({
    key: Buffer.from(encodedPrivateKey, "base64"),
    format: "der",
    type: "pkcs8",
  });
  const signature = sign(null, canonicalPayload(command, unsigned), key).toString("base64");
  return { ...command, trust: { ...unsigned, signature } };
}


function canonicalTechnicianGrantPayload(grant: TechnicianAccessView, trust: Omit<TechnicianTrustEnvelope, "signature">) {
  if (!grant.sessionId || !grant.technician || !grant.expiresAt || !grant.grantedAt) {
    throw new Error("Technician grant is incomplete and cannot be signed.");
  }
  return Buffer.from(JSON.stringify(sortJson({
    algorithm: trust.algorithm,
    audienceDeviceId: trust.audienceDeviceId,
    capabilities: grant.capabilities,
    expiresAt: normalizeTimestamp(grant.expiresAt),
    grantedAt: normalizeTimestamp(grant.grantedAt),
    issuedAt: normalizeTimestamp(trust.issuedAt),
    keyId: trust.keyId,
    nonce: trust.nonce,
    reason: grant.reason ?? "",
    scopeDeviceId: grant.scopeDeviceId,
    sessionId: grant.sessionId,
    technician: grant.technician,
  })), "utf8");
}

export function signTechnicianAccessGrant(grant: TechnicianAccessView): TechnicianAccessView {
  const posture = commandSigningPosture();
  const encodedPrivateKey = process.env.AGENT_COMMAND_SIGNING_PRIVATE_KEY_PKCS8_BASE64?.trim();
  if (!posture.configured || !posture.keyId || !encodedPrivateKey) return grant;
  const unsigned: Omit<TechnicianTrustEnvelope, "signature"> = {
    algorithm: "ed25519",
    keyId: posture.keyId,
    nonce: randomBytes(24).toString("base64url"),
    audienceDeviceId: grant.scopeDeviceId,
    issuedAt: new Date().toISOString(),
  };
  const key = createPrivateKey({ key: Buffer.from(encodedPrivateKey, "base64"), format: "der", type: "pkcs8" });
  const signature = sign(null, canonicalTechnicianGrantPayload(grant, unsigned), key).toString("base64");
  return { ...grant, trust: { ...unsigned, signature } };
}

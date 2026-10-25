export type DeviceCredentialStatus = "active" | "rotated" | "revoked";

export type StoredAgentDeviceCredential = {
  id: string;
  agentId: string;
  deviceId: string;
  tenantId: string;
  organizationId: string;
  environmentId: string;
  fingerprintSha256: string;
  certificateSerial?: string;
  status: DeviceCredentialStatus;
  issuedAt: string;
  expiresAt: string;
  rotatedAt?: string;
  graceUntil?: string;
  revokedAt?: string;
  lastAuthenticatedAt?: string;
  protocolCapabilities: string[];
};

export type DevicePeerIdentity = {
  fingerprintSha256: string;
  certificateSerial?: string;
};

export type HeaderReader = Pick<Headers, "get">;

export function normalizeFingerprintSha256(value: string | null | undefined) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase().replace(/^sha256:/, "").replaceAll(":", "");
  return /^[a-f0-9]{64}$/.test(normalized) ? normalized : null;
}

export function normalizeCertificateSerial(value: string | null | undefined) {
  if (!value) return null;
  const normalized = value.trim().toLowerCase().replaceAll(":", "").replaceAll(" ", "");
  return /^[a-f0-9]+$/.test(normalized) ? normalized.replace(/^0+(?=[a-f0-9])/, "") : null;
}

export function extractTrustedMtlsPeer(headers: HeaderReader, trustedProxy: boolean): DevicePeerIdentity | null {
  if (!trustedProxy) return null;
  const verified = headers.get("x-insideer-mtls-verified")?.trim().toLowerCase();
  if (verified !== "success") return null;
  const fingerprintSha256 = normalizeFingerprintSha256(headers.get("x-insideer-client-cert-fingerprint"));
  if (!fingerprintSha256) return null;
  const certificateSerial = normalizeCertificateSerial(headers.get("x-insideer-client-cert-serial"));
  return { fingerprintSha256, certificateSerial: certificateSerial || undefined };
}

export type DeviceCredentialEvaluation =
  | { ok: true }
  | { ok: false; code: "REVOKED" | "EXPIRED" | "ROTATED" | "DEVICE_MISMATCH" | "TENANT_MISMATCH" | "ENVIRONMENT_MISMATCH" | "SERIAL_MISMATCH" };

export function evaluateDeviceCredential(
  credential: StoredAgentDeviceCredential,
  expected: { deviceId?: string; tenantId?: string; environmentId?: string; certificateSerial?: string },
  nowMs = Date.now(),
): DeviceCredentialEvaluation {
  if (credential.revokedAt || credential.status === "revoked") return { ok: false, code: "REVOKED" };
  if (Date.parse(credential.expiresAt) <= nowMs) return { ok: false, code: "EXPIRED" };
  if (credential.status === "rotated") {
    if (!credential.graceUntil || Date.parse(credential.graceUntil) <= nowMs) return { ok: false, code: "ROTATED" };
  }
  if (expected.deviceId && credential.deviceId !== expected.deviceId) return { ok: false, code: "DEVICE_MISMATCH" };
  if (expected.tenantId && credential.tenantId !== expected.tenantId) return { ok: false, code: "TENANT_MISMATCH" };
  if (expected.environmentId && credential.environmentId !== expected.environmentId) return { ok: false, code: "ENVIRONMENT_MISMATCH" };
  if (credential.certificateSerial) {
    const storedSerial = normalizeCertificateSerial(credential.certificateSerial);
    const peerSerial = normalizeCertificateSerial(expected.certificateSerial);
    if (!storedSerial || !peerSerial || storedSerial !== peerSerial) {
      return { ok: false, code: "SERIAL_MISMATCH" };
    }
  }
  return { ok: true };
}

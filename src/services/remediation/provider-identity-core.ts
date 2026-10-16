export type ProviderCredentialLifecycleState = {
  expiresAt: string;
  revokedAt?: string | null;
  rotatedAt?: string | null;
  graceUntil?: string | null;
};

export type ProviderCredentialDecision =
  | { ok: true; phase: "active" | "rotation_grace" }
  | { ok: false; reason: "revoked" | "expired" | "rotation_grace_expired" };

export function evaluateProviderCredentialLifecycle(state: ProviderCredentialLifecycleState, nowMs = Date.now()): ProviderCredentialDecision {
  if (state.revokedAt) return { ok: false, reason: "revoked" };
  if (Date.parse(state.expiresAt) <= nowMs) return { ok: false, reason: "expired" };
  if (state.rotatedAt) {
    if (!state.graceUntil || Date.parse(state.graceUntil) <= nowMs) return { ok: false, reason: "rotation_grace_expired" };
    return { ok: true, phase: "rotation_grace" };
  }
  return { ok: true, phase: "active" };
}

export function providerScopeAllows(
  identity: { tenantId: string; organizationId?: string; environmentId?: string; capabilities: string[] },
  scope: { tenantId: string; organizationId: string; environmentId: string },
  capability: string,
) {
  return identity.tenantId === scope.tenantId
    && (!identity.organizationId || identity.organizationId === scope.organizationId)
    && (!identity.environmentId || identity.environmentId === scope.environmentId)
    && identity.capabilities.includes(capability);
}

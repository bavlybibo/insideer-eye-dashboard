import { createHash } from "node:crypto";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, child]) => child !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }
  return value;
}

export function canonicalPolicyPayload(policy: unknown) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    throw new TypeError("Policy payload must be an object.");
  }
  const { authority: _authority, ...unsigned } = policy as Record<string, unknown>;
  return JSON.stringify(canonicalize(unsigned));
}

export function policyPayloadSha256(policy: unknown) {
  return createHash("sha256").update(canonicalPolicyPayload(policy)).digest("hex");
}

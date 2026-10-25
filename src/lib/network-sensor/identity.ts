import { createHash } from "node:crypto";
import { networkFailure } from "@/lib/network-sensor/errors";
import type { NetworkIdentity, NetworkRecord, NetworkSourceIdentity } from "@/types/network-sensor";

export function canonicalNetworkJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalNetworkJson).join(",")}]`;
  return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8")))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalNetworkJson(item)}`).join(",")}}`;
}
export function networkDigest(value: unknown) { return createHash("sha256").update(canonicalNetworkJson(value)).digest("hex"); }
export function networkIdentityHash(components: readonly string[]) {
  const hash = createHash("sha256");
  for (const component of components) {
    const bytes = Buffer.from(component, "utf8");
    const length = Buffer.alloc(8); length.writeBigUInt64BE(BigInt(bytes.length));
    hash.update(length); hash.update(bytes);
  }
  return hash.digest("hex");
}

// Transport profile context is separate from immutable v1 source records. It
// never rewrites their IDs or adds fields to a closed v1 observation schema.
export function networkSourceIdentity(identity: NetworkIdentity, record: NetworkRecord, context: {
  sourceEpochId: string; streamKind: string; sourceRecordIdentity: string; sourceRecordSha256: string;
}): NetworkSourceIdentity {
  for (const value of [context.sourceEpochId, context.streamKind, context.sourceRecordIdentity]) {
    if (!value || Buffer.byteLength(value, "utf8") > 512) networkFailure("MALFORMED", 400, "A bounded source-generation identity is required.");
  }
  if (!/^[a-f0-9]{64}$/.test(context.sourceRecordSha256)) networkFailure("MALFORMED", 400, "Source digest is invalid.");
  const digest = networkIdentityHash(["network-observation-v2", identity.tenantId, identity.organizationId, identity.environmentId,
    identity.sensorId, identity.provider, context.sourceEpochId, context.streamKind, context.sourceRecordIdentity, context.sourceRecordSha256]);
  return { identityVersion: "network-observation-v2", sourceEpochId: context.sourceEpochId, streamKind: context.streamKind,
    sourceRecordIdentity: context.sourceRecordIdentity, sourceRecordSha256: context.sourceRecordSha256,
    originalObservationId: record.observationId, observationId: `network-observation-v2_${digest}` };
}

import { createHash } from "node:crypto";

import {
  AUTHORITY_RECEIPT_LIFETIME_MINUTES,
  CONTRACT_AUTHORITY_BUNDLE_SHA256,
  CONTRACT_AUTHORITY_VERSION,
  POLICY_AUTHORITY_RECEIPT_PROTOCOL,
} from "@/config/connected-experience";
import { canonicalPolicyPayload, policyPayloadSha256 } from "@/domain/agents/policy-authority";
import type { AgentIdentity, AgentPolicyDocument, PolicyAuthorityReceipt } from "@/types/agent-control-plane";

export { canonicalPolicyPayload, policyPayloadSha256 } from "@/domain/agents/policy-authority";

export function issuePolicyAuthority(policy: AgentPolicyDocument, identity: AgentIdentity, now = new Date()) {
  const bucketMs = 5 * 60 * 1000;
  const issuedAtDate = new Date(Math.floor(now.getTime() / bucketMs) * bucketMs);
  const bucket = issuedAtDate.getTime().toString(36);
  const unsigned: AgentPolicyDocument = {
    ...policy,
    issuedAt: issuedAtDate.toISOString(),
    etag: 'W/"' + policy.etag.replaceAll('"', "") + "." + bucket + '"',
    authority: undefined,
  };
  const policySha256 = policyPayloadSha256(unsigned);
  const audienceDigest = createHash("sha256")
    .update(identity.deviceId + ":" + policySha256 + ":" + issuedAtDate.toISOString())
    .digest("hex")
    .slice(0, 24);
  const receipt: PolicyAuthorityReceipt = {
    protocol: POLICY_AUTHORITY_RECEIPT_PROTOCOL,
    receiptId: "prc_" + audienceDigest,
    authorityVersion: CONTRACT_AUTHORITY_VERSION,
    authorityBundleSha256: CONTRACT_AUTHORITY_BUNDLE_SHA256,
    policySha256,
    audienceDeviceId: identity.deviceId,
    tenantId: identity.tenantId,
    organizationId: identity.organizationId,
    environmentId: identity.environmentId,
    issuedAt: issuedAtDate.toISOString(),
    expiresAt: new Date(issuedAtDate.getTime() + AUTHORITY_RECEIPT_LIFETIME_MINUTES * 60 * 1000).toISOString(),
  };
  return { policy: { ...unsigned, authority: receipt }, receipt, policySha256 };
}

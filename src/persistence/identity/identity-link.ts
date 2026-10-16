export type EndpointIdentityLink = {
  endpointUserKey: string;
  deviceId: string;
  agentId?: string;
  iamUserId?: string;
  state: "linked" | "unlinked" | "review";
  matchMethod: "explicit" | "exact_username" | "unmatched";
  confidence: number;
};

export function normalizeEndpointUserKey(value: string) {
  const raw = value.trim().toLowerCase();
  if (!raw || raw.startsWith("endpoint:") || raw.startsWith("agent-owner:")) return undefined;
  const colon = raw.lastIndexOf(":");
  const slash = Math.max(raw.lastIndexOf("\\"), raw.lastIndexOf("/"));
  const at = raw.indexOf("@");
  let normalized = raw;
  if (colon >= 0) normalized = raw.slice(colon + 1);
  if (slash >= 0) normalized = raw.slice(slash + 1);
  if (at > 0) normalized = normalized.slice(0, normalized.indexOf("@"));
  normalized = normalized.trim();
  return normalized || undefined;
}

export function normalizeIamUsername(value: string) {
  const raw = value.trim().toLowerCase();
  const slash = Math.max(raw.lastIndexOf("\\"), raw.lastIndexOf("/"));
  const at = raw.indexOf("@");
  let normalized = slash >= 0 ? raw.slice(slash + 1) : raw;
  if (at > 0) normalized = normalized.slice(0, normalized.indexOf("@"));
  return normalized;
}


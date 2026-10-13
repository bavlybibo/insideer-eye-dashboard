import "server-only";

import { trustedProxyHeaders } from "@/lib/security/trusted-proxy";

const forwardedIpPattern = /^[0-9a-fA-F:.]{2,64}$/;

export function trustedClientAddress(request: Request) {
  if (!trustedProxyHeaders(request.headers)) return "direct-client";
  const first = request.headers.get("x-forwarded-for")?.split(",", 1)[0]?.trim();
  if (first && forwardedIpPattern.test(first)) return first.toLowerCase();
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && forwardedIpPattern.test(realIp)) return realIp.toLowerCase();
  return "trusted-proxy-unknown-client";
}

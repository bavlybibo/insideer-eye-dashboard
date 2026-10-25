import "server-only";

import { authenticateServiceAccountToken } from "@/services/platform/service-account.service";

export async function authenticateServiceAccountRequest(request: Request) {
  const header = request.headers.get("authorization")?.trim();
  if (!header?.startsWith("Bearer ie_sa_")) return null;
  const account = await authenticateServiceAccountToken(header.slice("Bearer ".length));
  if (!account) return { ok: false as const, status: 401, message: "Invalid or expired service-account credential." };
  return { ok: true as const, account };
}

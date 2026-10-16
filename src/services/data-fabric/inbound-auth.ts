import "server-only";

import { getPostgresClient } from "@/repositories/postgres-insider-risk.repository";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { compareTokenDigest } from "@/services/data-fabric/secrets";
import type { IntegrationConnector } from "@/types/data-fabric";
import type { EntityScope } from "@/types/tenancy";

function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim();
}

function scopeFromHeaders(request: Request): EntityScope | undefined {
  const tenantId = request.headers.get("x-tenant-id")?.trim();
  const organizationId = request.headers.get("x-organization-id")?.trim();
  const environmentId = request.headers.get("x-environment-id")?.trim();
  if (!tenantId || !organizationId || !environmentId) return undefined;
  if ([tenantId, organizationId, environmentId].some((value) => value.length > 160)) return undefined;
  return { tenantId, organizationId, environmentId };
}

export async function authenticateIntegrationConnector(request: Request, connectorId: string) {
  const token = bearer(request);
  const scope = scopeFromHeaders(request);
  if (!token || !scope) return { ok: false as const, status: 401, message: "Connector authentication and scope headers are required." };
  const sql = getPostgresClient();
  const connector = await withRlsScope(sql, scope, async (tx) => {
    const rows = await tx<{ record: IntegrationConnector }[]>`select record from integration_connectors where id=${connectorId} limit 1`;
    return rows[0]?.record;
  });
  if (!connector || connector.state !== "enabled" || !["webhook","http_push"].includes(connector.transport)) {
    return { ok: false as const, status: 403, message: "Connector is not enabled for inbound delivery." };
  }
  if (!compareTokenDigest(token, connector.tokenSha256)) return { ok: false as const, status: 401, message: "Connector credential is invalid." };
  return { ok: true as const, scope, connector };
}

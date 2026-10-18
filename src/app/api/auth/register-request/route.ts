import { createHash, randomUUID } from "node:crypto";

import { getCorrelationId, parseJsonBody } from "@/lib/api/request";
import { validateMutationRequest } from "@/lib/api/mutation-security";
import { apiAccepted, apiError } from "@/lib/api/response";
import { logEvent } from "@/lib/observability";
import { checkRegistrationRateLimit, getRequestIp, recordRegistrationAttempt } from "@/lib/auth/rate-limit";
import {
  resolveTenantAuthContext,
  tenantAuthScopeKey,
  tenantRegistrationEmailAllowed,
} from "@/lib/auth/tenant-context";
import { getPostgresClient } from "@/repositories/postgres-insider-risk/client";
import { withRlsScope } from "@/repositories/postgres-insider-risk/rls";
import { registrationRequestSchema } from "@/schemas/auth.schema";
import { recordSecurityAuditEvent } from "@/services/insider-risk/audit.service";

function emailFingerprint(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 20);
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  const mutationSecurity = validateMutationRequest(request);
  if (!mutationSecurity.ok) {
    return apiError(mutationSecurity.message, mutationSecurity.status, undefined, "ACCESS_DENIED", { correlationId });
  }

  let tenant;
  try {
    tenant = resolveTenantAuthContext(request.headers);
  } catch {
    return apiError(
      "This application hostname is not mapped to an onboarding tenant.",
      421,
      undefined,
      "ACCESS_DENIED",
      { correlationId },
    );
  }

  const parsed = await parseJsonBody(request, registrationRequestSchema, { maximumBytes: 8 * 1024 });
  if (!parsed.ok) {
    return apiError("Enter a valid name, work email and access reason.", 422, parsed.issues, "VALIDATION_FAILED", {
      correlationId,
      scope: tenant,
    });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const ip = getRequestIp(request);
  const throttleScope = tenantAuthScopeKey(tenant);
  const limit = await checkRegistrationRateLimit(email, ip, throttleScope);
  if (!limit.allowed) {
    return apiError(
      "Too many access requests were submitted recently. Try again later.",
      429,
      { retryAfterSeconds: limit.retryAfterSeconds },
      "RATE_LIMITED",
      {
        correlationId,
        scope: tenant,
        headers: { "retry-after": String(limit.retryAfterSeconds) },
      },
    );
  }
  await recordRegistrationAttempt(email, ip, throttleScope);

  const id = `reg_${randomUUID()}`;
  const eligible = tenantRegistrationEmailAllowed(tenant, email);
  let storedStatus = "not_stored";

  if (eligible) {
    const sql = getPostgresClient();
    try {
      const rows = await withRlsScope(
        sql,
        tenant,
        async (tx) => tx<{ id: string; status: string }[]>`
        insert into registration_requests (
          id,tenant_id,organization_id,environment_id,
          email,full_name,organization,department,access_reason,status,
          request_count,last_requested_at,created_at,updated_at
        ) values (
          ${id},${tenant.tenantId},${tenant.organizationId},${tenant.environmentId},
          ${email},${parsed.data.fullName},${parsed.data.organization || null},
          ${parsed.data.department || null},${parsed.data.accessReason},'pending',1,now(),now(),now()
        )
        on conflict (tenant_id,organization_id,environment_id,lower(email)) do update set
          full_name = case when registration_requests.status <> 'fulfilled' then excluded.full_name else registration_requests.full_name end,
          organization = case when registration_requests.status <> 'fulfilled' then excluded.organization else registration_requests.organization end,
          department = case when registration_requests.status <> 'fulfilled' then excluded.department else registration_requests.department end,
          access_reason = case when registration_requests.status <> 'fulfilled' then excluded.access_reason else registration_requests.access_reason end,
          status = case when registration_requests.status = 'rejected' then 'pending' else registration_requests.status end,
          request_count = registration_requests.request_count + 1,
          last_requested_at = now(),
          updated_at = now()
        returning id,status
      `,
      );
      storedStatus = rows[0]?.status ?? "pending";
    } catch (error) {
      logEvent("error", "auth.registration_persistence_failed", { correlationId, error });
      return apiError("The access request could not be saved.", 500, undefined, "UNKNOWN_ERROR", {
        correlationId,
        scope: tenant,
      });
    }
  }

  await recordSecurityAuditEvent({
    ...tenant,
    type: "auth.registration_requested",
    actorType: "system",
    targetId: emailFingerprint(email),
    correlationId,
    outcome: eligible ? "pending" : "success",
    details: {
      tenantKey: tenant.key,
      organizationProvided: Boolean(parsed.data.organization),
      departmentProvided: Boolean(parsed.data.department),
      accessReasonProvided: true,
      eligibleDomain: eligible,
      storedStatus,
      ipKnown: ip !== "unknown" && ip !== "direct-client",
    },
  });

  return apiAccepted(
    `If the address is eligible for ${tenant.displayName}, the access request is now queued for administrative review. No credentials are issued from this page.`,
    { status: "received" as const },
    { source: "backend-core", scope: tenant, correlationId },
  );
}

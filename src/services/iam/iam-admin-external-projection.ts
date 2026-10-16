import "server-only";

import type { loadIamAdminRows } from "@/repositories/iam-admin.repository";
import type { IamAdminAuditEvent, IamAdminProvider, IamAdminServiceAccount } from "@/types/iam-admin";

type IamAdminRows = Awaited<ReturnType<typeof loadIamAdminRows>>;

function text(value: unknown) {
  return value === null || value === undefined ? undefined : String(value);
}

function number(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function instant(value: unknown) {
  if (value === null || value === undefined) return undefined;
  return new Date(String(value)).toISOString();
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.map(String) : [];
}

export function projectIamAdminExternalSurfaces(data: IamAdminRows) {
  const providers = data.providerRows.map<IamAdminProvider>((row) => ({
    id: String(row.id),
    key: String(row.provider_key),
    kind: String(row.kind) as IamAdminProvider["kind"],
    ownership: String(row.ownership) as IamAdminProvider["ownership"],
    state: String(row.state) as IamAdminProvider["state"],
    ...(text(row.issuer) ? { issuer: text(row.issuer) } : {}),
    configurationReference: String(row.configuration_reference),
    identityCount: number(row.identity_count),
    mappedGroupCount: number(row.mapped_group_count),
    verifierStatus: String(row.kind) === "OIDC" ? "QUALIFIED" : "NOT_APPLICABLE",
    allowedAlgorithms:
      String(row.kind) === "OIDC"
        ? (process.env.OIDC_ALLOWED_ALGORITHMS?.split(",")
            .map((value) => value.trim())
            .filter(Boolean) ?? ["RS256"])
        : [],
    updatedAt: instant(row.updated_at) ?? new Date(0).toISOString(),
  }));

  const serviceAccounts = data.serviceRows.map<IamAdminServiceAccount>((row) => ({
    id: String(row.id),
    ...(text(row.principal_id) ? { principalId: text(row.principal_id) } : {}),
    name: String(row.name),
    description: String(row.description ?? ""),
    state: String(row.state) as IamAdminServiceAccount["state"],
    permissions: stringArray(row.permissions),
    ownerId: String(row.owner_id),
    ...(instant(row.last_used_at) ? { lastUsedAt: instant(row.last_used_at) } : {}),
    ...(text(row.key_id)
      ? {
          activeCredential: {
            keyId: String(row.key_id),
            secretPrefix: String(row.secret_prefix),
            issuedAt: instant(row.issued_at) ?? new Date(0).toISOString(),
            expiresAt: instant(row.expires_at) ?? new Date(0).toISOString(),
            ...(instant(row.credential_last_used_at) ? { lastUsedAt: instant(row.credential_last_used_at) } : {}),
          },
        }
      : {}),
    updatedAt: instant(row.updated_at) ?? new Date(0).toISOString(),
  }));

  const decisionAudit = data.decisionRows.map<IamAdminAuditEvent>((row) => ({
    id: String(row.id),
    kind: "AUTHORIZATION_DECISION",
    ...(text(row.principal_id) ? { actor: text(row.principal_id) } : {}),
    action: String(row.permission_id),
    target: `${String(row.legacy_effect)} / ${String(row.target_effect)}`,
    scope: `${String(row.organization_id)} / ${String(row.environment_id)}`,
    reason: String(row.reason_code),
    result: String(row.target_effect),
    decisionId: String(row.id),
    correlationId: String(row.correlation_id),
    ...(row.authority_revision !== null ? { authorityRevision: number(row.authority_revision) } : {}),
    authenticationContext: (row.authentication_context_summary ?? {}) as IamAdminAuditEvent["authenticationContext"],
    occurredAt: instant(row.occurred_at) ?? new Date(0).toISOString(),
  }));
  const mutationAudit = data.auditRows.map<IamAdminAuditEvent>((row) => ({
    id: String(row.id),
    kind: "AUTHORITY_MUTATION",
    ...(text(row.actor_id) ? { actor: text(row.actor_id) } : {}),
    action: String(row.event_type),
    ...(text(row.target_id) ? { target: text(row.target_id) } : {}),
    scope: `${String(row.organization_id)} / ${String(row.environment_id)}`,
    ...(text(row.reason) ? { reason: text(row.reason) } : {}),
    result: String(row.outcome),
    ...(text(row.correlation_id) ? { correlationId: text(row.correlation_id) } : {}),
    occurredAt: instant(row.occurred_at) ?? new Date(0).toISOString(),
  }));
  const audit = [...decisionAudit, ...mutationAudit]
    .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
    .slice(0, 400);
  return { providers, serviceAccounts, audit };
}

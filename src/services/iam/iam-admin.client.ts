import type { IamAssignmentPreview, IamAssignmentPreviewInput } from "@/types/iam-admin";

type ClientResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function post<T>(url: string, payload: unknown, fallback: string): Promise<ClientResult<T>> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await response.json()) as { data?: T; error?: { message?: string } };
  if (!response.ok || body.data === undefined) {
    return { ok: false, message: body.error?.message ?? fallback };
  }
  return { ok: true, data: body.data };
}

export function previewIamAdminAssignment(input: IamAssignmentPreviewInput) {
  return post<IamAssignmentPreview>(
    "/api/admin/identity-access/assignments/preview",
    input,
    "Preview failed.",
  );
}

export function revokeIamAdminSession(sessionId: string, reason: string) {
  return post<unknown>(
    "/api/admin/security/sessions",
    { action: "revoke_session", sessionId, reason },
    "Revocation failed.",
  );
}

export function createIamAdminServiceAccount(input: {
  name: string;
  description: string;
  permission: string;
  ttlDays: number;
}) {
  return post<{ token: string }>(
    "/api/admin/security/service-accounts",
    {
      name: input.name,
      description: input.description,
      permissions: [input.permission],
      ttlDays: input.ttlDays,
    },
    "Creation failed.",
  );
}

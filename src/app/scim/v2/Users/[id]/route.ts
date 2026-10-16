import { readJsonBody } from "@/lib/api/request";
import { authenticateScim, parseIfMatch, scimError, scimJson } from "@/lib/auth/scim";
import { findIamUserById } from "@/services/iam/directory.service";
import { auditScim } from "@/services/iam/scim-audit";
import {
  IamVersionConflictError,
  patchUser,
  replaceUser,
  scimUser,
} from "@/services/iam/scim.service";

async function boundedScimBody(request: Request) {
  const parsed = await readJsonBody(request, 256 * 1024);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.data;
}

function base(request: Request) {
  return `${new URL(request.url).origin}/scim/v2`;
}

function mutationError(error: unknown) {
  if (error instanceof IamVersionConflictError) {
    return scimError(412, error.message, "mutability");
  }
  if (error instanceof Error && error.message.includes("If-Match")) {
    return scimError(400, error.message, "invalidValue");
  }
  return scimError(400, error instanceof Error ? error.message : "Invalid SCIM user update.", "invalidValue");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  const user = await findIamUserById(auth.scope, id);
  return user
    ? scimJson(scimUser(user, base(request)), 200, { etag: `W/"${user.version}"` })
    : scimError(404, "User not found.");
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  try {
    const expectedVersion = parseIfMatch(request);
    const user = await replaceUser(auth.scope, id, await boundedScimBody(request), expectedVersion);
    if (!user) return scimError(404, "User not found.");
    await auditScim(auth.scope, auth.tokenId, "user_replaced", user.id);
    return scimJson(scimUser(user, base(request)), 200, { etag: `W/"${user.version}"` });
  } catch (error) {
    return mutationError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  try {
    const expectedVersion = parseIfMatch(request);
    const user = await patchUser(auth.scope, id, await boundedScimBody(request), expectedVersion);
    if (!user) return scimError(404, "User not found.");
    await auditScim(auth.scope, auth.tokenId, "user_patched", user.id);
    return scimJson(scimUser(user, base(request)), 200, { etag: `W/"${user.version}"` });
  } catch (error) {
    return mutationError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  try {
    const expectedVersion = parseIfMatch(request);
    const user = await replaceUser(auth.scope, id, { active: false }, expectedVersion);
    if (!user) return scimError(404, "User not found.");
    await auditScim(auth.scope, auth.tokenId, "user_deactivated", user.id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return mutationError(error);
  }
}

import { readJsonBody } from "@/lib/api/request";
import { authenticateScim, parseIfMatch, scimError, scimJson } from "@/lib/auth/scim";
import { auditScim } from "@/services/iam/scim-audit";
import {
  IamVersionConflictError,
  createOrReplaceGroup,
  deleteIamGroup,
  findIamGroupById,
  patchGroup,
  scimGroup,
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
  return scimError(400, error instanceof Error ? error.message : "Invalid SCIM group update.", "invalidValue");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  const group = await findIamGroupById(auth.scope, id);
  return group
    ? scimJson(scimGroup(group, base(request)), 200, { etag: `W/"${group.version}"` })
    : scimError(404, "Group not found.");
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const { id } = await params;
  if (!(await findIamGroupById(auth.scope, id))) return scimError(404, "Group not found.");
  try {
    const expectedVersion = parseIfMatch(request);
    const group = await createOrReplaceGroup(
      auth.scope,
      await boundedScimBody(request),
      id,
      expectedVersion,
    );
    await auditScim(auth.scope, auth.tokenId, "group_replaced", group.id);
    return scimJson(scimGroup(group, base(request)), 200, { etag: `W/"${group.version}"` });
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
    const group = await patchGroup(auth.scope, id, await boundedScimBody(request), expectedVersion);
    if (!group) return scimError(404, "Group not found.");
    await auditScim(auth.scope, auth.tokenId, "group_patched", group.id);
    return scimJson(scimGroup(group, base(request)), 200, { etag: `W/"${group.version}"` });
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
    const deleted = await deleteIamGroup(auth.scope, id, expectedVersion);
    if (!deleted) return scimError(404, "Group not found.");
    await auditScim(auth.scope, auth.tokenId, "group_deleted", id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return mutationError(error);
  }
}

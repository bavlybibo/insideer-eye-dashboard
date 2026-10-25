import { readJsonBody } from "@/lib/api/request";
import { authenticateScim, scimError, scimJson } from "@/lib/auth/scim";
import { auditScim } from "@/services/iam/scim-audit";
import {
  LIST_SCHEMA,
  ScimFilterError,
  createOrReplaceGroup,
  queryGroups,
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

function pageNumber(raw: string | null, fallback: number, maximum?: number) {
  const parsed = Number(raw ?? fallback);
  const value = Number.isFinite(parsed) ? Math.max(1, Math.trunc(parsed)) : fallback;
  return maximum ? Math.min(maximum, value) : value;
}

export async function GET(request: Request) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  const url = new URL(request.url);
  const start = pageNumber(url.searchParams.get("startIndex"), 1);
  const count = pageNumber(url.searchParams.get("count"), 100, 200);
  try {
    const result = await queryGroups(auth.scope, url.searchParams.get("filter"), start, count);
    return scimJson({
      schemas: [LIST_SCHEMA],
      totalResults: result.totalResults,
      startIndex: start,
      itemsPerPage: result.groups.length,
      Resources: result.groups.map((group) => scimGroup(group, base(request))),
    });
  } catch (error) {
    if (error instanceof ScimFilterError) return scimError(400, error.message, "invalidFilter");
    throw error;
  }
}

export async function POST(request: Request) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  try {
    const group = await createOrReplaceGroup(auth.scope, await boundedScimBody(request));
    const body = scimGroup(group, base(request));
    await auditScim(auth.scope, auth.tokenId, "group_created", group.id, {
      displayName: group.displayName,
    });
    return scimJson(body, 201, {
      location: body.meta.location,
      etag: body.meta.version,
    });
  } catch (error) {
    return scimError(
      409,
      error instanceof Error ? error.message : "Unable to provision group.",
      "uniqueness",
    );
  }
}

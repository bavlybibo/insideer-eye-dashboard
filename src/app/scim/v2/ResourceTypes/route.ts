import { authenticateScim, scimError, scimJson } from "@/lib/auth/scim";
import {
  ENTERPRISE_USER_SCHEMA,
  GROUP_SCHEMA,
  LIST_SCHEMA,
  USER_SCHEMA,
} from "@/services/iam/scim.service";

const RESOURCE_TYPE_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:ResourceType";

export async function GET(request: Request) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  return scimJson({
    schemas: [LIST_SCHEMA],
    totalResults: 2,
    startIndex: 1,
    itemsPerPage: 2,
    Resources: [
      {
        schemas: [RESOURCE_TYPE_SCHEMA],
        id: "User",
        name: "User",
        endpoint: "/Users",
        schema: USER_SCHEMA,
        schemaExtensions: [{ schema: ENTERPRISE_USER_SCHEMA, required: false }],
      },
      {
        schemas: [RESOURCE_TYPE_SCHEMA],
        id: "Group",
        name: "Group",
        endpoint: "/Groups",
        schema: GROUP_SCHEMA,
      },
    ],
  });
}

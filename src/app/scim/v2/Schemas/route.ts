import { authenticateScim, scimError, scimJson } from "@/lib/auth/scim";
import {
  ENTERPRISE_USER_SCHEMA,
  GROUP_SCHEMA,
  LIST_SCHEMA,
  USER_SCHEMA,
} from "@/services/iam/scim.service";

const SCHEMA_RESOURCE = "urn:ietf:params:scim:schemas:core:2.0:Schema";

const common = {
  caseExact: false,
  returned: "default",
  uniqueness: "none",
} as const;

const resources = [
  {
    schemas: [SCHEMA_RESOURCE],
    id: USER_SCHEMA,
    name: "User",
    description: "INSIDEER EYE SCIM user resource.",
    attributes: [
      { name: "userName", type: "string", multiValued: false, required: true, mutability: "readWrite", ...common, uniqueness: "server" },
      { name: "externalId", type: "string", multiValued: false, required: false, mutability: "readWrite", ...common },
      { name: "displayName", type: "string", multiValued: false, required: false, mutability: "readWrite", ...common },
      { name: "active", type: "boolean", multiValued: false, required: false, mutability: "readWrite", ...common },
      {
        name: "emails",
        type: "complex",
        multiValued: true,
        required: true,
        mutability: "readWrite",
        ...common,
        subAttributes: [
          { name: "value", type: "string", multiValued: false, required: true, mutability: "readWrite", ...common },
          { name: "primary", type: "boolean", multiValued: false, required: false, mutability: "readWrite", ...common },
          { name: "type", type: "string", multiValued: false, required: false, mutability: "readWrite", ...common },
        ],
      },
      {
        name: "roles",
        type: "complex",
        multiValued: true,
        required: false,
        mutability: "readWrite",
        ...common,
        subAttributes: [
          { name: "value", type: "string", multiValued: false, required: true, mutability: "readWrite", ...common },
        ],
      },
    ],
  },
  {
    schemas: [SCHEMA_RESOURCE],
    id: ENTERPRISE_USER_SCHEMA,
    name: "EnterpriseUser",
    description: "Enterprise extension used for department metadata.",
    attributes: [
      { name: "department", type: "string", multiValued: false, required: false, mutability: "readWrite", ...common },
    ],
  },
  {
    schemas: [SCHEMA_RESOURCE],
    id: GROUP_SCHEMA,
    name: "Group",
    description: "INSIDEER EYE SCIM group resource.",
    attributes: [
      { name: "displayName", type: "string", multiValued: false, required: true, mutability: "readWrite", ...common, uniqueness: "server" },
      { name: "externalId", type: "string", multiValued: false, required: false, mutability: "readWrite", ...common },
      {
        name: "members",
        type: "complex",
        multiValued: true,
        required: false,
        mutability: "readWrite",
        ...common,
        subAttributes: [
          { name: "value", type: "string", multiValued: false, required: true, mutability: "readWrite", ...common },
          { name: "$ref", type: "reference", referenceTypes: ["User"], multiValued: false, required: false, mutability: "readOnly", ...common },
        ],
      },
    ],
  },
];

export async function GET(request: Request) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  return scimJson({
    schemas: [LIST_SCHEMA],
    totalResults: resources.length,
    startIndex: 1,
    itemsPerPage: resources.length,
    Resources: resources,
  });
}

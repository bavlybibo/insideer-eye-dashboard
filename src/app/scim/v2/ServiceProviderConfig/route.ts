import { authenticateScim, scimError, scimJson } from "@/lib/auth/scim";

const SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig";

export async function GET(request: Request) {
  const auth = authenticateScim(request);
  if (!auth.ok) return scimError(auth.status, auth.message);
  return scimJson({
    schemas: [SCHEMA],
    patch: { supported: true },
    bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
    filter: { supported: true, maxResults: 200 },
    changePassword: { supported: false },
    sort: { supported: false },
    etag: { supported: true },
    authenticationSchemes: [
      {
        type: "oauthbearertoken",
        name: "Bearer Token",
        description: "Tenant-scoped bearer token stored only as a SHA-256 digest.",
        specUri: "https://www.rfc-editor.org/rfc/rfc6750",
        primary: true,
      },
    ],
  });
}

import "server-only";

export {
  issueRemediationProviderCredential,
  listRemediationProviderAudit,
  listRemediationProviderCredentials,
  revokeRemediationProviderCredential,
  rotateRemediationProviderCredential,
} from "@/repositories/postgres-insider-risk/provider-identity.repository";

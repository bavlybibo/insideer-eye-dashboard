# Organization management

Organization, environment and tenant scope is part of the authoritative IAM/security boundary. Directory identity comes from canonical IAM/OIDC/SCIM; endpoint observations never silently become directory accounts. Explicit identity links are audited and require `users.manage`.

External identity/device providers are optional and disabled by default. PostgreSQL FORCE RLS protects scoped data independently from UI/API filtering.

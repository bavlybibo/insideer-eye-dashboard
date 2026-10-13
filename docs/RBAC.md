# RBAC

RBAC is server-enforced and scope-aware. Permissions are evaluated before the service enters the tenant/org/environment database scope; FORCE RLS remains a second independent boundary.

Key permission families cover SOC investigation/response, hunting/detection engineering, exposure/remediation, endpoint remediation, endpoint privilege, support, identity, Data Fabric, enterprise platform, service accounts, restore authorization, retention and audit export. Governed response approvals keep `approvals.request` and `approvals.review`; obsolete generic approval-management, workflow/job and AI permissions are not part of the active product surface.

Service accounts use a fixed read-only allowlist and cannot inherit human administrator roles. Restore approval is separated from restore request. JIT policy approval is separated from policy management.

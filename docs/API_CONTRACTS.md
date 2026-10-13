# API contracts

The browser communicates with the INSIDEER EYE API layer; it does not call endpoint agents or third-party providers directly. Active routes are generated into OpenAPI from maintained Route Handlers and schemas.

API responses use a canonical envelope with one timestamp field. Mutation routes use typed validation, RBAC, scope checks and idempotency where required. Provider failures use explicit error states rather than synthetic success.

Active product families include Agent control, SOC/hunting/detection/cases, endpoint and exposure remediation, support, IAM/enterprise security, Data Fabric and platform administration. Dormant generic AI/workflow/job/approval-management APIs were removed in 0.63.1; governed approval request/review remains part of response safety.

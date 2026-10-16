# API lifecycle

INSIDEER EYE keeps one canonical API surface per active product capability. Legacy aliases exist only when they have a documented successor and sunset date. Dormant feature-gated APIs are removed rather than left as unaudited production routes.

## Rules

- New APIs must be represented in `src/config/api-contracts.ts` and generated OpenAPI.
- Compatibility aliases must identify the canonical successor and a bounded sunset.
- Route removal must update OpenAPI, RBAC, feature flags, navigation, tests and documentation in the same release.
- Internal harness routes are not public product APIs and must remain separately authenticated.
- A redirect must never shadow a live application route.

0.63.1 removes dormant AI/workflow/job/approval-management surfaces. Governed response approval permissions (`approvals.request`, `approvals.review`) remain because they are active safety controls.

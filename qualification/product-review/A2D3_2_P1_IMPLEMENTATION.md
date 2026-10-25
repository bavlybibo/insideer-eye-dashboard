# A2D3.2 P1 Product Surface Closure

Date: 2026-10-13

## Scope

This record closes only A2D3.2 P1. It does not reopen the accepted P0 USB implementation, change the authoritative USB contract, introduce a broad file-policy engine, begin P2, begin A2D4, or begin IAM-C.1.

## Implemented

- Added shared elastic queue/primary/context, table/detail, and investigation layouts across the accepted P1 operational surfaces.
- Completed the Employee Companion routes: Home, My Device, Notifications, Support, Privacy & Access, and Settings.
- Kept Employee routing restricted to the `employee` role and `employee.portal`; operator shell data and controls remain absent from the Employee shell.
- Preserved existing service contracts, IAM enforcement, Agent boundaries, and authoritative USB current/history/response semantics.
- Added endpoint identity observation timestamps through additive migration `046_endpoint_identity_observation_timestamps.sql`.
- Removed the stale `/my-device` redirect and corrected the typed Employee support identity predicate.
- Propagated the production CSP nonce through the theme bootstrap while retaining nonce-only script execution.
- Fixed operator sidebar foreground ownership so light-theme content remains readable on the intentionally dark navigation surface.

## Employee QA Authority

- User: `usr_ce2cf9c5430e4542b0ebcd7faf297741`, `a2d3.p1.employee.qa@insideer.local`, active, SCIM sourced, role `employee`.
- Principal: `prn_37ac59fcc767f7bee1a26e4cb0e77f60`, kind `USER`, state `ACTIVE`.
- Membership: `mem_37ac59fcc767f7bee1a26e4cb0e77f60`, state `ACTIVE`.
- Membership scopes retain the required organization parent `org_finco_demo` and exact environment `env_production` within `tenant_insideer_demo`.
- Sole effective role assignment: `employee_self_service` at `ENVIRONMENT org_finco_demo/env_production`.
- Effective permission: `employee.portal` only.
- Explicit endpoint link: `agent-owner:employee.2@finco.example` to device `sd1_device_02` and Agent `sd1_agent_02`, confidence 100.
- Browser qualification used short-lived local database-backed sessions with AMR `qualification_fixture` and rotation reason `a2d3_2_p1_browser_qualification`; all `ses_a2d3_p1_*` sessions were removed after qualification.
- No plaintext credential was placed in source, tests, screenshots, logs, or qualification evidence.

## Support Truth

- Reused ticket `sd1_ticket_1`, `Employee acknowledgement required`.
- State `waiting_on_employee`, priority `urgent`, three messages.
- Employee view exposes technician identity and displayed delivery state.
- No remote-support session exists; no provider confirmation or acquisition/open provenance was fabricated.

## Verification

- P0 regression: PASS; A2D3.2 operator USB audit 19/19 PASS.
- Node.js 22.16.0 and npm 10.9.2.
- Typecheck PASS; lint PASS across 1081 files.
- Unit tests PASS: 236/236.
- R8 architecture 27/27; R13.1 navigation 22/22; R13.2 design 20/20; R13.3 accessibility 22/22; R13.4 workspace 21/21.
- Canonical `verify:quality`: PASS.
- Production build: PASS; 128 generated route pages.
- Docker image `insideer-eye-dashboard:a2d3-2-p1`: PASS.
- Exact-package Playwright closure: PASS, 1/1.

## Acceptance State

A2D3.2 P0 and P1 are accepted. A2D3.2 is complete for the mandatory and P1 scope. P2 remains deferred as `remaining consistency repairs`. A2D4 and IAM-C.1 have not started.

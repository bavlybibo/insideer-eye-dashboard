# A2D3.2 P1 Visual Acceptance

Date: 2026-10-13
Runtime: `http://127.0.0.1:3112`

## Employee Matrix

The scoped Employee QA principal completed authenticated review of `/employee`, `/my-device`, `/my-notifications`, `/my-support`, `/privacy-access`, and `/my-settings` at 1920, 1440, 1024, and 390 CSS pixels: 24 route/width checks.

- Home: protection posture and attention actions render without operator controls.
- My Device: authoritative linked device `FINCO-WS-002` renders from the explicit identity link.
- Notifications: `Employee acknowledgement required` is visible.
- Support: technician identity, three-message conversation, displayed state, and `No remote-support session` are visible.
- Privacy & Access and Settings: employee-scoped content renders at all four widths.
- Employee logout returns to `/login`.
- Employee access to `/incidents`, `/soc/detections`, and `/admin/identity-access` is denied at `/unauthorized`.
- Document and body widths equal the viewport for all 24 checks; horizontal overflow is zero.

## Operator Recheck

- Support was reviewed in dark mode at 1920, 1440, 1024, and 390 CSS pixels.
- Support was reviewed in light mode at 1440 CSS pixels after correcting the dark-sidebar foreground contract.
- Operator priorities, queue filters, selected case, conversation, identity context, endpoint context, and SLA context remain readable and non-overlapping.
- Operator smoke passed for `/incidents`, `/support`, `/soc/detections`, `/soc/entity-graph`, `/team`, `/endpoint-control`, and `/agents/agent_7566d1bd-031a-49f4-9cf2-ae471da07820`.
- The operator is denied from `/employee` at `/unauthorized`.

## Evidence

Screenshots are stored under `test-results/a2d3-2-p1/`:

- Employee Home and Support at 1920, 1440, 1024, and 390.
- Operator Support dark at 1920, 1440, 1024, and 390.
- Operator Support light at 1440.

The exact-package browser result is 1/1 PASS with zero console errors and zero horizontal-overflow findings. Dark and light Support captures were visually inspected after the final rebuild.

## Acceptance

- Employee Home: PASS.
- Employee Device: PASS.
- Employee Notifications: PASS.
- Employee Support: PASS.
- Employee Privacy: PASS.
- Employee Settings: PASS.
- Employee responsive matrix: PASS.
- Employee/operator RBAC negatives: PASS.
- Support final visual recheck: PASS.
- Operator smoke: PASS.
- A2D3.2 P1: PASS.
- A2D3.2 complete: YES.
- Ready for A2D4: YES.
- Ready for IAM-C.1: NO.

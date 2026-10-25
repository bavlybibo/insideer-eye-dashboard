# A2D5 P1.25 Support Surface Review

Status: QUALIFIED
Baseline: Dashboard `c1b7eb54301fcfb66a4ab15b6b8824b9dc362c36`; Agent `f5ded3743f7fc077df9254288d4dbf845cdb2467`
Change class: D2 frontend interaction and presentation refinement
Owners: Dashboard Support workspace and Employee companion presentation
Contracts: Unchanged
Security boundary: Unchanged; server permissions remain authoritative
Native proof required: No; browser/runtime and Dashboard regression evidence required

## Problem And Scope

The Support domain already implements a server-paged queue, ticket detail, assignment, internal notes, lifecycle governance, realtime events, delivery receipts, SLA state, and consent-bound attended support. The desktop workspace exposed those truths, but medium and mobile layouts stacked all panes without an explicit operator flow. Messages, notes, and lifecycle history were also split across panes, making chronology harder to scan.

This closure improves the existing operator and employee presentation without adding a provider, action, mutation, route, persisted state, permission, or Agent capability.

Success means:

- the operator can move deliberately between queue, case, and context on constrained viewports;
- selected rows expose programmatic state;
- existing messages, private notes, and case history appear in one bounded chronological timeline;
- User, endpoint, Agent service, and support-case identities remain distinct;
- resolution copy does not claim endpoint verification or employee confirmation;
- Employee Support remains privacy-scoped and visually distinct from the operator workspace;
- every visible control below maps to an existing contract or local navigation state.

Non-goals: ticket creation from the employee web shell, new support filters, new SLA calculations, new remote actions, backend workflow changes, Agent UI, IAM-C.1, Windows qualification, or production release promotion.

## Authority Map

| Surface | Authority | Existing contract / provider | Result |
| --- | --- | --- | --- |
| `/support` | Dashboard Support read model | `getSupportQueuePage`, `getSupportTicketDetail` | Operator queue and selected case |
| Queue search/filter/page | Server query | `/api/support`, `supportQueueQuerySchema` | Real server-bounded filtering and cursor pagination |
| Conversation | Support service | `/api/support/messages` | Governed operator messages and receipts |
| Ownership | Support governance | ticket assignment route + `support.assign` | Team and eligible IAM assignee |
| Notes | Support governance | ticket notes route + `support.note` | Technician-only persistence and audit without note content |
| Lifecycle | Support governance | lifecycle route + resolve/escalate permissions | Typed legal transitions and resolution record |
| Attended support | Remote support state machine | session routes + step-up permissions | Consent and provider truth; no implied screen access |
| Employee Support | Employee-scoped projection | `getSupportSubjectSnapshot` | Read-only current status, messages, and consent state |
| Agent Detail support tab | Agent support context | `AgentSupportContext` | Ticket/session projection and command trust |
| User 360 | User service | support subject snapshot | User-scoped support pivots |
| Endpoint Control | Existing route contract | `agent` query selection | Endpoint operational pivot |
| Incident relationship | Existing query context | `/support?incident=...` | Contextual queue and reversible incident pivot |

## Control Inventory

| Control | Classification | Authority / behavior |
| --- | --- | --- |
| Queue search | FILTER | Server query after bounded debounce |
| Queue view chips | FILTER | Existing `SupportQueueFilter` values only |
| Queue rows | LOCAL_UI_STATE | Select one server-returned ticket; now exposes `aria-pressed` |
| Load more | REAL_ACTION | Existing cursor-bounded queue read |
| Queue / Case / Context navigator | LOCAL_UI_STATE | Responsive presentation only |
| Back to queue | LOCAL_UI_STATE | Responsive presentation only |
| Conversation / Remote session | LOCAL_UI_STATE | Changes selected case subview only |
| Load older messages | REAL_ACTION | Existing message cursor read |
| Send support message | REAL_ACTION | `support.message`; loading/success/failure already surfaced |
| Sender role selector | LOCAL_UI_STATE | Existing message payload enum |
| Require acknowledgement | LOCAL_UI_STATE | Existing security-prompt contract |
| User 360 pivot | NAVIGATION | Existing `/users/[userId]` route when IAM identity exists |
| Agent Detail pivot | NAVIGATION | Existing `/agents/[agentId]` route |
| Endpoint Control pivot | NAVIGATION | Existing `/endpoint-control?agent=...` selection contract |
| Assignment controls | REAL_ACTION | `support.assign`; eligible IAM assignees only |
| Lifecycle controls | REAL_ACTION | Existing typed transitions and server permission checks |
| Resolution | REAL_ACTION | Case-resolution record only; active remote session blocks it |
| Escalation | REAL_ACTION | Existing `support.escalate` transition to Security Operations |
| Add internal note | REAL_ACTION | `support.note`; content excluded from security audit payload |
| Request view-only | REAL_ACTION | Existing `support.remote.view`; employee consent required |
| Request control / JIT | REAL_ACTION | Existing step-up and employee-consent transitions |
| End attended session | REAL_ACTION | Existing revoke/end transition |
| Session/provider facts | READ_ONLY | Agent/provider-observed state only |
| Employee case list | NAVIGATION | Existing `/my-support?case=...` route |
| Employee conversation/status | READ_ONLY | Employee-scoped projection |
| Employee web create/reply | UNAVAILABLE | No employee-browser mutation contract; Agent-authenticated endpoints are not reused as web authority |
| Native Agent Support UI | UNAVAILABLE | Not applicable; no native Agent support page exists |

PLACEHOLDER controls: none.

## Behavioral Contract

GIVEN an operator with `support.view`, WHEN the queue loads, THEN server-returned requests and observed timestamps are shown without fabricated SLA or health values.

GIVEN a queue row is selected on a constrained viewport, WHEN detail resolves, THEN the case pane opens and Queue/Case/Context navigation remains keyboard reachable.

GIVEN messages, internal notes, and lifecycle history exist, WHEN a case is viewed, THEN those existing records are sorted chronologically and labeled by event class without inventing endpoint evidence.

GIVEN a case has a resolution summary, WHEN it is displayed, THEN the UI identifies it as a case record and explicitly keeps endpoint verification separate.

GIVEN remote authorization without provider capability, WHEN the remote context renders, THEN the UI preserves the degraded provider truth and does not claim screen visibility.

ON read or mutation failure, the existing notice path remains authoritative and retains the selected case. No optimistic success state is introduced.

## Invariants

### Security

- UI visibility does not replace API authorization.
- Existing confirmations, step-up requirements, and consent transitions remain unchanged.
- No new endpoint response control is introduced.

### Privacy

- Internal notes remain operator-only.
- Employee Support does not expose tenant-wide data, Agent internals, or operator controls.
- Support content is not relabeled as endpoint telemetry.

### Truth / Authority

- Priority remains support priority, not security severity.
- Case resolution, endpoint action success, technical verification, and employee confirmation remain distinct.
- HTTP reachability is not used to infer Agent health.

### Persistence / Recovery

- No persistence or migration changes.
- All mutations continue through the existing services and repositories.

### Runtime / Lifecycle

- Existing realtime coalescing, pagination, and bounded timeline reads remain in place.
- No per-row polling or additional API request is added.

### Compatibility / Migration

- No contract, route, schema, database, or Agent compatibility change.

### Performance / Resource Bounds

- Timeline merges only the already-bounded selected-ticket messages, notes, and history in memory.
- Queue pagination remains server-cursor bounded.

### UI / Accessibility / Operator Clarity

- Responsive pane controls expose pressed and disabled semantics.
- Selected queue rows expose `aria-pressed` and an operational label.
- Status meaning remains textual and is not color-only.
- Long content uses wrapping or bounded truncation with the detailed value available in the selected case.

### Qualification / Provenance

- Dashboard tests, typecheck, audits, production build, Docker build, browser review, SBOM, Trivy, and exact image rollback must bind to the final commit.
- Accepted capacity evidence is inherited because no backend, polling, query, or runtime capacity behavior changed.

## Final Qualification Evidence

- Qualified runtime source: Dashboard commit `048fec9658336d2e31a3e67379f441e88edbf934`.
- Qualified runtime tree: `11cf76ea2c71410375f73f23796d0050b480ae73`.
- Tracked-source manifest SHA-256: `b0d4a550943181847e9403901922e416226810eae0e88643e0a08628cf2d0116`.
- Dashboard tests: 253/253 PASS.
- Support audit: 13/13 PASS.
- Browser widths: 1920 / 1728 / 1600 / 1440 / 1280 / 1024 / 768 / 390 PASS.
- Browser console errors: 0.
- Horizontal document overflow: 0.
- Qualified Dashboard image: `sha256:0163c58dc31b9adf5823015ac4053d0b06b2da3a818df676b2510885767b1a07`.
- Dashboard SBOM SHA-256: `9500e6866b78df8477a8abfb19ae7d33edfb896bcc8f4db83f1e9f5eac7d79b5`.
- Container SBOM SHA-256: `b6f6f9848cd94b211b3b95f3c5af746503b70f864a0de4dab8cac6dbeb20b06c`.
- Trivy: 0 vulnerabilities.
- Exact Dashboard rollback: PASS.
- `SUPPORT_FUNCTIONAL_AUTHORITY_CHANGE = NONE`.

This record is post-qualification documentation. It does not create a new runtime or product qualification identity.

## Rollback

Revert the single P1.25 Dashboard commit. No schema, data, provider, Agent, or contract rollback is required.

## Functional Authority

`SUPPORT_FUNCTIONAL_AUTHORITY_CHANGE = NONE`

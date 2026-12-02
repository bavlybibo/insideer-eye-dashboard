# Contributing to INSIDEER EYE

This is private engineering software. Repository access does not grant a public redistribution license. Keep credentials, endpoint data, private keys and raw qualification receipts out of Git and review attachments.

## Choose the right source

Use the immutable `windows-dev-preview-20261201.2` tag to reproduce the published artifact. The reviewed product continuation is `codex/windows-development-preview-20261201`; inspect its current commit and actual PR base before branching. Default `main` still contains historical source and current discovery documentation. Dashboard's preview lineage and historical main are unrelated histories: do not combine them by force or retarget a PR without reconciliation.

Create a narrowly scoped `codex/<change>` branch from the appropriate inspected base. Use clear commits such as `fix(storage): preserve pending result after restart` or `docs(install): clarify runtime prerequisites`. Never force-push a shared branch, replace a release tag, bypass required CI or silently substitute old source for a corrected candidate.

## Ownership and toolchains

- HTTP boundary: `src/app/api/`; schemas: `src/schemas/`; authorization: `src/lib/auth/` and `src/lib/api/`.
- Domain orchestration: `src/services/`; persistence and transactions: existing repository modules under `src/lib/`.
- UI: existing workspace components, shared primitives and design-system CSS. Keep domain logic out of presentational components.
- Setup and migrations: `scripts/` and `database/migrations/`; tests: `tests/unit/`, `tests/integration/`, `tests/e2e/`.
- Pinned Backend toolchain: Node 22.16.0, npm 10.9.2; reviewed database baseline PostgreSQL 16.16.

The Windows Agent and existing Linux implementation share Backend contracts, not OS implementation code. Preserve genuine platform/provider limitations. AI integration is excluded from the present baseline.

## Make and verify a change

After `npm ci`, use `npm run typecheck`, `npm run lint:ci`, `npm run test:unit` and the affected existing source audits. `npm run audit:source` is the canonical source-audit aggregate. `npm run build` validates the production build. Database integration and browser suites require their documented isolated environment and preflights; do not point them at a retained developer database. There is no `verify:full` or `release:gate` command in this source snapshot.

Do not weaken an assertion to accommodate a defective fixture. Record the exact source, test command, actual exit code, ignored tests and environmental limits. Keep original failures; later independent passes are separate evidence. Re-run affected gates when a change invalidates prior results, rather than reusing historical counts.

## Shared contracts and security review

Changes to enrollment, credentials, scope, signatures, nonce/replay history, journal format, command/result binding, capabilities, telemetry, policy or ACK semantics need positive and denied-path fixtures. Check Windows and Linux independently. Preserve atomic terminal-state/result/audit persistence and RLS. Never use owner/superuser credentials as application runtime, infer identity from spoofable proxy headers or silently fall back to simulated telemetry.

External effects and result delivery are separate events. Preserve explicit indeterminate outcomes; database idempotency alone cannot establish exactly-once action execution. Upgrades must retain valid identity, pending results and replay state.

## UI and documentation

Use shared controls, typography and truthful loading/empty/error/stale/unavailable states. Accessible names, keyboard operation, visible focus and meaningful text labels are required. Review narrow layouts, zoom, light/dark presentation, reduced motion and screen-reader behavior; report what was actually tested. See [Accessibility](ACCESSIBILITY.md).

Screenshots must come from the actual product; label synthetic fixtures and sanitize at capture. Diagrams are architecture explanations, not runtime evidence. Keep README concise and link stable historical records from the engineering-status page.

## Pull request and release review

- State the concrete trigger, previous behavior, correction and affected trust boundary.
- List tests actually executed and unresolved risks; include sanitized fixtures or visuals where useful.
- Preserve module ownership, least privilege, authorization, local privacy and artifact provenance.
- At least one reviewer approves before merge. Required CI and branch protections remain in force.
- Identify the exact source commit, locked dependencies, build flags, executable/package SHA-256 and signing status for artifact changes.
- Publish changed artifacts under a new immutable release identity. Documentation-only changes do not justify replacing an existing asset.

Service installation, enrollment, database provisioning, credential changes, privileged providers, signing and ingress need their actual authorized environment and explicit scope. Repository publication authority does not imply runtime authority.

# Contributing

## Branches

- `main`: release candidates that have passed the complete release gate
- `develop`: integrated staging work
- `feature/<ticket>-<description>`: feature branches
- `fix/<ticket>-<description>`: fixes

## Commit convention

Use Conventional Commits:

```text
feat(shell): add responsive navigation
fix(auth): reject untrusted mutation origins
refactor(ui): extract status badge variants
```

## Architecture rules

- Keep pages and workspace components dependent on canonical domain types, not provider-specific payloads.
- Put external system translation in server-only adapters under `src/services`.
- Validate external input and provider output with Zod at the boundary.
- Keep credentials and provider tokens out of `NEXT_PUBLIC_*` variables.
- Do not silently replace a failed live provider with demo data.
- Keep browser mutations behind authentication, authorization, input validation, and mutation-origin validation.
- Long-running operations must become durable jobs rather than blocking HTTP requests.
- Preserve tenant, environment, correlation, idempotency, approval, audit, and verification context.

## UI rules

- Use shared Button, Card, Input, Select, DataTable, dialog, state, and typography primitives.
- Do not introduce arbitrary font sizes when a shared typography scale fits.
- Do not hide primary behavior behind row double-click, hover-only controls, color alone, or pointer-only interaction.
- Every interactive control needs an accessible name, visible focus, keyboard behavior, and disabled explanation where relevant.
- Preserve full detail on mobile through progressive disclosure or detail cards rather than deleting important fields.
- Keep live, stale, demo, inferred, unavailable, prepared, approved, executed, and verified states visually distinct.
- Keep React components at or below 365 lines and TypeScript support modules at or below 380 lines; extract responsibilities before raising a limit.
- Keep source lines at or below 900 characters and CSS ownership modules below 15 KB / 700 lines.

## Pull request checklist

- Public APIs, contracts, and component props are typed.
- Business logic is outside presentational components.
- Loading, empty, error, stale, permission, and provider-unavailable states are covered.
- Mutations have authorization, idempotency, audit, and verification behavior.
- Keyboard-only and screen-reader behavior is verified.
- Responsive behavior is checked at 320, 375, 768, 1024, 1366, and 1920 widths.
- Chromium, Firefox, WebKit, Mobile Chrome, and Mobile Safari coverage is considered.
- Dark, light, reduced-motion, and forced-colors behavior is considered.
- New provider payloads include schemas and sanitized contract fixtures.
- `npm run audit:source` passes.
- Dependency-backed `npm run verify:full` passes before release.
- Production changes pass `npm run release:gate` from a clean checkout.
- At least one reviewer approves.

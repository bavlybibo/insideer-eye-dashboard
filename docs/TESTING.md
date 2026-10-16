# Testing

R9 introduces three complementary test layers. Static release audits remain useful, but they are no longer the only quality signal.

## Unit tests

`npm run test:unit`

Unit tests use Node's built-in test runner with Node 22 type stripping and import production TypeScript modules directly. They currently cover Support SLA/lifecycle behavior, attended Remote Support transitions/idempotency, employee-safe Agent Support projections, and OIDC MFA assurance rules. No database, browser, or network is required.

## PostgreSQL integration tests

`TEST_DATABASE_RUNTIME_URL=postgres://insideer_runtime:.../insideer_eye_test npm run test:integration`

The integration URL is intentionally separate from `DATABASE_URL`. The runner refuses databases whose name does not contain `test`. The supplied role must be the migrated runtime role with `NOSUPERUSER` and `NOBYPASSRLS`; tests verify that posture before exercising tenant/org/environment RLS. Run all migrations and runtime grants against the isolated test database before the suite.

Current integration coverage verifies registration tenant isolation, FORCE-RLS posture on sensitive Support/Auth tables, the remote-session partial unique invariant, and exact-state OIDC bootstrap policy shape.

## Browser E2E tests

Install browsers once after dependencies are installed:

`npx playwright install chromium`

Then run an isolated test deployment and execute:

`E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e`

The preflight refuses non-local targets unless `E2E_ALLOW_NONLOCAL=true` is explicitly set. Mutating authenticated Support tests require dedicated isolated credentials through `E2E_BREAK_GLASS_EMAIL` and `E2E_BREAK_GLASS_PASSWORD`; no test credential is committed to source.

E2E coverage starts with unauthenticated fail-closed API/navigation boundaries, login trust/open-redirect behavior, a real short-lived break-glass sign-in path, and authenticated Support/realtime workspace verification.

## Promotion sequence

A production-capable CI runner should execute, in order:

1. `npm ci`
2. `npm run test:unit`
3. `npm run typecheck`
4. `npm run verify:quality`
5. migrate a fresh PostgreSQL test database and apply runtime grants
6. `npm run test:integration`
7. `npm run build`
8. start the built app against the isolated test database
9. `npm run test:e2e`

R9 deliberately does not weaken or replace the existing R1-R8/A1/A2/A4 audits. R10 is responsible for committing the dependency lockfile and wiring these commands into reproducible CI.

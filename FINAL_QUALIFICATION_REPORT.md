# Insideer Eye Dashboard — Pass 6 Executable Qualification

Candidate: **Pass6-RC1**

## Executed evidence

- Pass 5 canonical ZIP hash verified before modification.
- Pass 5 source hash reproduced before modification.
- Node: `v22.16.0`; npm: `10.9.2`.
- Unit suite: **89/89 PASS** (`qualification/pass6/unit/dashboard-unit.log`).
- `npm ci`: **FAIL** because the required `package-lock.json` is absent.
- PostgreSQL integration preflight: **BLOCKED / preflight exit 1** because `TEST_DATABASE_RUNTIME_URL` and a PostgreSQL runtime are unavailable.
- Cross-component security posture consistency: **PASS**.
- Static qualification: **21 PASS / 2 FAIL**.

## Not executed

A clean dependency install, lint, typecheck, quality and production build were not run because the mandatory lockfile/`npm ci` prerequisite did not succeed. Real PostgreSQL failure injection, database-role/RLS qualification and real mTLS ingress/CA/bypass/revocation tests were not run because the required infrastructure is unavailable.

OIDC mature-library migration remains unresolved because the npm registry preflight timed out and no legitimate declared JOSE dependency can be installed in this environment.

## Verdict

**NOT QUALIFIED**

See `qualification/pass6/dashboard-result.json` and the raw `qualification/pass6/` evidence tree.

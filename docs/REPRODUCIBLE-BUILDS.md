# R10 reproducible builds

R10 makes dependency and build resolution explicit. The supported toolchain is **Node 22.16.0 + npm 10.9.2** everywhere: `.nvmrc`, `.node-version`, `package.json`, CI, and the digest-pinned Docker base image.

## Lockfile policy

`package-lock.json` is a release input, not build output. Normal setup, CI, and Docker builds use `npm ci` only and refuse to fall back to `npm install`.

The one-time bootstrap command is:

```bash
npm run lockfile:bootstrap
```

Run it only from a trusted, registry-connected environment using Node 22.16.0 and npm 10.9.2. Review the complete dependency diff, run `npm run lockfile:check`, then commit the lockfile. CI is intentionally prohibited from generating or rewriting it.

A dependency refresh is deliberate:

```bash
R10_REGENERATE_LOCKFILE=true npm run lockfile:bootstrap
npm run lockfile:check
npm ci --no-audit --no-fund
npm run ci:source
```

## Biome

Biome `2.5.10` is pinned exactly as a development dependency. R10 starts with a conservative correctness/suspicious-rule gate so adoption does not hide the existing product behavior behind a mass style rewrite.

```bash
npm run lint
npm run lint:ci
npm run format
npm run format:check
```

Formatting is available for deliberate cleanup commits; lint is the mandatory CI gate.

## CI

`.github/workflows/quality.yml` uses immutable action commit SHAs and runs three independent jobs:

1. **source-quality** — lockfile validation, Biome, TypeScript, unit tests, cumulative source gates, and production Next build.
2. **postgres-integration** — migrations as DB owner, then R9 RLS/invariant tests through a `NOSUPERUSER NOBYPASSRLS` runtime role.
3. **public-e2e** — local-only Playwright security/login surface checks. Credentialed E2E remains an isolated-environment extension.

The workflow token is read-only and checkout does not persist credentials.

## Docker

The Docker build uses `node:22.16.0-alpine` pinned to index digest `sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e`.

The image has separate targets:

- `migrator`: one-shot database-owner migration job.
- `runtime`: web/scheduler runtime; it never runs migrations on startup.

`docker-compose.yml` requires the migration job to finish successfully before the console starts.

## Release gate

Strict R10 closure requires all of the following in a connected build environment:

```bash
npm run lockfile:check
npm ci --no-audit --no-fund
npm run lint:ci
npm run typecheck
npm run test:unit
npm run verify:quality
npm run test:integration
npm run build
npm run r10:repro:audit
```

Playwright requires its Chromium binary and a running isolated app as defined by the CI workflow.

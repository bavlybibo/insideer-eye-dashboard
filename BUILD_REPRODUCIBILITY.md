# Dashboard Build Reproducibility

## Current state

`package-lock.json` is present and is the authoritative npm dependency graph.
The supported toolchain is Node `22.16.0` and npm `10.9.2`; both package
metadata and the pinned container build enforce those versions. Production
builds use `npm ci`, `npm run lockfile:check`, source qualification, typecheck,
unit tests, and the Next.js production build.

This is source-level reproducibility, not a claim that independently built
images are bit-for-bit identical. Exact release artifact provenance, SBOM,
vulnerability review, image digest recording, and signing are A2D5 P1 gates.

## Clean build

```text
npm ci --no-audit --no-fund
npm run lockfile:check
npm run typecheck
npm run test:unit
npm run verify:quality
npm run build
docker compose build --pull=false migrate console
```

Record Node/npm versions, source commit, package and lockfile hashes, and final
image digests. A pre-existing `node_modules` directory is not clean-install
evidence.

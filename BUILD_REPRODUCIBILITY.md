# Dashboard Build Reproducibility — Closure Pass 5

## Result

**FAIL — `package-lock.json` is absent.**

Node expectation: **22.16.0**  
npm expectation: **10.9.2**

The environment preflight confirmed that npm registry/cache conditions have not improved. Earlier legitimate offline generation failed `ENOTCACHED`. Pass 5 therefore did not repeat busywork and did not hand-author dependency resolution or integrity hashes.

## Required next-host procedure

On a trusted registry-enabled host using npm 10.9.2:

```text
npm install --package-lock-only
# verify package.json/package-lock consistency and record SHA-256
# from a clean source copy with no populated node_modules:
npm ci
npm run lint
npm run typecheck
npm run test:unit
npm run quality
npm run build
```

Capture Node/npm/Next.js versions, package manifest/lock hashes, command outputs and final candidate source identity. A populated pre-existing `node_modules` tree is not clean-install evidence.

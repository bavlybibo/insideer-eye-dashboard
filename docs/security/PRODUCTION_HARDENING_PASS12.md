# Pass12 — Production hardening

This pass closes five pre-GA engineering decisions without inventing unsupported security claims.

- Diagnostics are privacy-safe, hashed and secret-scanned before packaging.
- Release CI creates hosted artifact provenance and SPDX dependency inventory.
- Windows Agent binaries use a managed Authenticode signing path; Dashboard artifacts rely on content digest + hosted attestation rather than Windows signing semantics.
- Hardware-bound endpoint TLS is formally assigned to a Schannel/CNG implementation track; current PEM/rustls transport is not relabeled as hardware-bound.
- PPL/ELAM is classified as a conditional vendor/certification program, not a source-level switch.

The pass improves the release boundary but does not claim that hosted attestation, Azure signing, Schannel hardware-bound TLS, or PPL/ELAM are proven until their respective external/native workflows actually run.

## Current reproducibility blocker

The supplied Pass11/Pass12 source archive does **not** contain `package-lock.json`. Production CI intentionally keeps `npm ci` and `npm run lockfile:check`; it is therefore **blocked by design** rather than silently falling back to `npm install`. Generate the lock once with `npm run lockfile:bootstrap` from a trusted registry-connected environment running Node 22.16.0 + npm 10.9.2, review the dependency graph/integrities, and commit it before claiming reproducible Dashboard release provenance.

`npm run production-release:readiness` reports this condition as a release blocker.

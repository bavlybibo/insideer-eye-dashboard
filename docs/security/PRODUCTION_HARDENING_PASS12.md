# Pass12 — Production hardening

This pass closes five pre-GA engineering decisions without inventing unsupported security claims.

- Diagnostics are privacy-safe, hashed and secret-scanned before packaging.
- Release CI creates hosted artifact provenance and SPDX dependency inventory.
- Windows Agent binaries use a managed Authenticode signing path; Dashboard artifacts rely on content digest + hosted attestation rather than Windows signing semantics.
- Hardware-bound endpoint TLS is formally assigned to a Schannel/CNG implementation track; current PEM/rustls transport is not relabeled as hardware-bound.
- PPL/ELAM is classified as a conditional vendor/certification program, not a source-level switch.

The pass improves the release boundary but does not claim that hosted attestation, Azure signing, Schannel hardware-bound TLS, or PPL/ELAM are proven until their respective external/native workflows actually run.

## Current reproducibility state

The historical missing-lockfile blocker is closed. `package-lock.json` is
tracked, `npm ci` is mandatory, and the Node 22.16.0/npm 10.9.2 toolchain is
pinned in package metadata and the container build. Exact release artifact
provenance, SBOM review, image digest recording, vulnerability review, and
external signing remain candidate-specific A2D5 P1 work; the presence of the
lockfile does not itself establish a production release.

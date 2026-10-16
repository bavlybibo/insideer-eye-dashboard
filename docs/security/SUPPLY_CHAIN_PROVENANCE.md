# Dashboard supply-chain provenance

The dashboard release pipeline separates ordinary quality CI from release provenance.

A production dashboard artifact must be traceable to the exact repository revision and locked `package-lock.json`. Hosted CI performs `npm ci`, source-quality gates, typecheck, unit tests and production build. The release archive and SPDX SBOM are then submitted to GitHub Artifact Attestations so consumers can verify which repository/workflow produced them.

A locally generated checksum or JSON provenance file is not treated as SLSA Build L2. Hosted, signed provenance is required for that class of claim. Build L3 is not claimed by this repository merely because the workflow exists.

Secrets and runtime environment files are never packaged into the release archive or diagnostic artifact. Deployment configuration is injected at runtime through the deployment secret boundary.

## Attestation packaging

The immutable release archive is the attestation subject. Its SPDX SBOM is attached as an SBOM attestation to that archive, and both Sigstore/GitHub bundles are retained as external evidence. They are not embedded in the tarball they attest, avoiding circular artifact identity.

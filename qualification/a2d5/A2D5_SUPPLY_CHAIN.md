# A2D5 P1 Supply Chain

Date: 2026-10-19
Starting snapshot: `snapshot-a2d5-p0-2026-10-18`

## Authority

The candidate record binds Dashboard and Agent commits and trees, sorted
tracked-source manifests, lockfiles, pinned toolchains and base images,
migration head, image identity, SBOMs, and evidence hashes. Agent remains at
commit `d910af2494f95ae70186ee3926bdf9c73a32ed53`, tree
`821b69bf7ef95e36d38024ac83ca480e8412608c`. Version strings are not artifact
authority.

`tools/qualification/a2d5-p1-supply-chain.mjs` generates ignored deterministic
candidate identity, Dashboard and Agent SPDX, license inventories, and a
recursive SHA-256 evidence index. Database material, runtime configuration, and
credentials remain untracked.

## Dependency and vulnerability results

- Dashboard resolution is locked by `package-lock.json`; the exact Node
  22.16.0/npm 10.9.2 Linux-musl install passed. The lock includes matching Biome
  2.5.10 Windows and Linux-musl packages.
- Agent resolution is locked by `Cargo.lock`; `cargo metadata --locked` emitted
  289 packages. No Agent source or package bytes changed.
- Dashboard SPDX contains 174 packages, Agent SPDX 289, and the Docker Scout
  container SPDX 450.
- `npm audit` reported 0 informational, low, moderate, high, critical, or total
  vulnerabilities.
- Rust vulnerability audit is `TOOLING_UNAVAILABLE` because `cargo-audit` is not
  installed. Container CVE scanning is `BLOCKED_EXTERNAL_AUTHORITY` because
  Docker Scout required Docker-ID authentication. Neither is represented as a
  clean scan.

## License inventory

Dashboard inventory contains 173 entries and Agent inventory 289; both have
zero `UNKNOWN` licenses. Dashboard metadata includes LGPL-3.0-or-later libvips
packages, MPL-2.0 packages, and CC-BY-4.0 metadata. Agent metadata includes its
proprietary workspace package, one MPL-2.0 package, and an optional LGPL choice.
These are flagged for distribution/legal review; no legal compatibility
conclusion is made.

## Signing truth

| State | Result |
| --- | --- |
| `SIGNING_IMPLEMENTATION_READY` | `YES`; fail-closed Agent Authenticode, MSI, update metadata/package, timestamp, publisher, and verification paths are present. |
| `TRUSTED_SIGNING_CREDENTIAL_AVAILABLE` | `NO` |
| `ARTIFACT_SIGNED` | `NO` |
| `SIGNATURE_VERIFIED` | `NOT_EXECUTED` |
| Signing execution | `BLOCKED_EXTERNAL_AUTHORITY` |

The hosted workflow defines source-bound archives, SPDX, candidate identity,
and GitHub attestations, but P1 performs no push or hosted run. Local metadata
is not a transparency-log attestation or a SLSA-level claim.


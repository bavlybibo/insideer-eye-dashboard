# A2D5 P1 Supply Chain

Date: 2026-10-18  
Starting snapshot: `snapshot-a2d5-p0-2026-10-18`

## Authority

The Dashboard candidate is identified by repository commit, Git tree, sorted
tracked-source manifest SHA-256, `package-lock.json`, Dockerfile, migration
head, image digest, SBOM hashes, and qualification result. The unchanged Agent
authority is commit `d910af2494f95ae70186ee3926bdf9c73a32ed53` with tree
`821b69bf7ef95e36d38024ac83ca480e8412608c`; `Cargo.lock`, package hashes,
and its SBOM complete that identity. Version strings alone are not authority.

`tools/qualification/a2d5-p1-supply-chain.mjs` emits candidate identity,
Dashboard and Agent SPDX records, license inventories, and a SHA-256 evidence
index under ignored `qualification/evidence/a2d5-p1/`. Generated evidence,
runtime configuration, credentials, and database material remain untracked.

## Dependency integrity

- Dashboard resolution is locked by `package-lock.json` and validated with Node
  22.16.0/npm 10.9.2 on Windows and Linux-musl. The lock contains matching
  Biome 2.5.10 binaries for those platforms.
- Agent resolution is locked by `Cargo.lock`; inventory generation invokes
  `cargo metadata --locked` and rejects an unlocked graph.
- The Dashboard Node base and PostgreSQL deployment image are digest-pinned.
- Local path and Git dependencies are reported as findings rather than silently
  treated as registry dependencies.

## Vulnerability and license policy

Runtime-reachable critical or high findings require remediation or a blocked
candidate. Audit output is evidence, not permission to mass-upgrade. Unknown,
copyleft, or non-redistributable license metadata requires review; this record
does not provide legal advice.

Exact audit counts and inventory hashes are recorded in generated candidate
evidence after the final local commit.

## Signing truth

| State | Result |
| --- | --- |
| `SIGNING_IMPLEMENTATION_READY` | Agent Authenticode, MSI, update-package, and metadata signing and verification paths are implemented and fail closed. Hosted Dashboard artifact attestations are defined. |
| `TRUSTED_SIGNING_CREDENTIAL_AVAILABLE` | `NO` in this qualification environment. |
| `ARTIFACT_SIGNED` | `NO` for the local P1 candidate. |
| `SIGNATURE_VERIFIED` | `NOT_EXECUTED` without an organization-trusted credential. |
| Signing execution | `BLOCKED_EXTERNAL_AUTHORITY` |

No fake certificate or signing identity is created. Production distribution
requires organization-controlled code-signing credentials, timestamp service,
publisher policy, and successful signature verification.

## Provenance boundary

The pinned GitHub workflow can produce identity-bound archives, SPDX, and
GitHub attestations when run on an authorized remote ref. Local JSON is
deterministic evidence metadata, not a hosted transparency-log attestation and
not a SLSA level claim. P1 stops before push, tag creation, or main promotion.


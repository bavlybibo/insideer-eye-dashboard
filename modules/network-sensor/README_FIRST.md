# README FIRST - Network Team

## What this package is

This is an implementation handoff for an independent INSIDEER EYE Network sensor/data domain. It is not permission to rewrite the current Dashboard or endpoint Agents. Current `/network` views are primarily Agent-derived; the proposed canonical contracts in this package are not yet production authority.

## Mission

Deliver a small, correct, independently testable v0.1 using Zeek JSON plus PCAP-through-Zeek replay, provider-neutral canonical records, scoped persistence/API, passive asset discovery, truthful sensor health, and four deterministic detections.

## Read in this order

1. `CURRENT_INTEGRATION_BOUNDARY.md`
2. `TEAM_NETWORK_MODULE.md`
3. `contracts/proposed/README.md`
4. `api-reference/PROPOSED_NETWORK_API.md`
5. `detection-pack/README.md`
6. `starter-code/network-contract-starter/README.md`
7. `test-reference/QUALIFICATION_MATRIX.md`

## Do not touch

Do not modify endpoint Agents, sealed H13, current IAM/RLS, DetectionEvidenceV1, existing migrations, or current Dashboard routes in place. Return isolated proposals/patches for review.

## Authoritative contracts

Shared Authority 1.4/truth/scope/detection references are under `contracts/authoritative/`. Network schemas under `contracts/proposed/` are `PROPOSED` and require central approval.

## Basic starter tests

```bash
cd starter-code/network-contract-starter
cargo fmt --all -- --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

## First milestone

Known Zeek conn/dns/TLS fixtures must normalize to exact canonical JSON, validate, persist in a local repository, and fire only the expected deterministic detections. No Dashboard or endpoint Agent is required.

## Return format

Return the tree from `TEAM_NETWORK_MODULE.md` Section 26 and classify every requirement as `DONE`, `PARTIAL`, `NOT IMPLEMENTED`, `BLOCKED`, or `NOT APPLICABLE`. Include source/container hashes, lockfiles, SBOM, fixture hashes, replay/test results, and live qualification evidence.


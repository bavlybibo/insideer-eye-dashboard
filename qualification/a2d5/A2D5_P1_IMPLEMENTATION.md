# A2D5 P1 Implementation

Date: 2026-10-18

## Scope

P1 changes only release-assurance metadata, cross-platform locked tooling,
deterministic evidence generation, provenance workflow authority, and
qualification/runbook records. It adds no product feature, route, migration,
Agent source, sensor, response command, file-provenance capability, kernel
component, IAM-C.1 work, or HA claim.

## Source changes

- Make the existing Biome 2.5.10 lock complete for pinned Linux-musl hosted
  qualification while preserving Windows authority and all dependency versions.
- Align the hosted provenance workflow with Agent `0.20.0-beta.5`, P0 database
  role configuration, package-lock-only SPDX generation, and exact source
  identity capture.
- Add `a2d5:p1:release-assurance:audit` for immutable source assertions.
- Add `a2d5:p1:supply-chain` for exact candidate, SBOM, license, and hash evidence.
- Add the bounded P1 release, rollback, compatibility, capacity, failure, DR,
  supply-chain, and candidate records.

## Explicit non-changes

Agent remains exactly at commit `d910af2494f95ae70186ee3926bdf9c73a32ed53`.
The P0 and A2D4 tags, `main`, H13, production data, and primary FOX are untouched.
P1 does not create a final tag or push a qualified checkpoint.


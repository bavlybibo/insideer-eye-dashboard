# contracts-proposed — return copy + additive proposals

Contents:

1. Byte-identical copies of every file from `contracts/proposed/` (the
   handoff's PROPOSED schemas — still governed by PACKAGE_MANIFEST.sha256 at
   the source location).
2. `network-observation-envelope-v1.schema.json` — NEW additive proposal by
   the network team: the producer batch envelope referenced by handoff §11
   but not included in the package. Binds scope, batch identity, and the
   1,000-observation bound; `additionalProperties:false`.

## Open contract issue (escalated, KNOWN_GAPS #1)

The shipped `network-common-v1.schema.json` rejects its own record fixtures
under draft 2020-12 (`$defs/Base` sets `additionalProperties:false` while
records extend Base via `allOf`). The team proposes removing
`additionalProperties` from `$defs/Base` only — the record-level
`unevaluatedProperties:false` already enforces the exact closed set. This
wording change requires Contract Authority approval; until then the contract
tests document the derivation and pin the defect with a test.

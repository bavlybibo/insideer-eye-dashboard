# A2D4 P0 Remote Snapshot Lineage

## Provenance

- Historical A2D3.2 baseline: `04aa64c2a54f380797318a11f77696cf0f66d518`
- Original locally accepted A2D4 P0: `7e6cd1fa046ef6dd15a0136b053eb48a2b4583db`
- Sanitized remote checkpoint: the root commit containing this record on `checkpoint/a2d4-p0-sanitized-2026-10-16`

The original accepted commit remains local qualification evidence and is not rewritten or pushed. Because historical Dashboard `main` contains repository-hygiene artifacts, the sanitized checkpoint is an intentional root source snapshot with no parent. Historical provenance remains preserved on `main` and `snapshot-a2d3.2-2026-10-13`.

## Sanitization

Both cross-repository audits now require the explicit `A2D3_AGENT_ROOT` environment variable through one shared resolver. The raw offline dependency-attempt output was removed, its result was summarized in sanitized Markdown, and a narrow ignore rule prevents that generated output class from re-entering source control.

Exact non-product differences from the original accepted commit:

- `tools/resolve-agent-source-root.mjs`: added the shared explicit environment resolver.
- `tools/a2d3-2-operator-usb-audit.mjs`: replaced the fixed Agent path with the shared resolver.
- `tools/a2d3-endpoint-operations-audit.mjs`: replaced the fixed Agent path with the shared resolver and aligned its compatibility assertion with the accepted heartbeat 1.3 enum.
- `qualification/lockfile-offline-attempt.txt`: removed raw generated qualification output.
- `qualification/github-snapshot/GITHUB_PRE_PUSH_AUDIT.md`: added a safe summary of the offline lockfile attempt.
- `.gitignore`: added a narrow ignore rule for generated lockfile-attempt output.
- `qualification/a2d4/A2D4_REMOTE_SNAPSHOT_LINEAGE.md`: added this sanitized lineage bridge.

Runtime and product source are byte-equivalent to the original accepted P0 commit. Only audit tooling, repository hygiene, and qualification documentation differ.

`PRODUCT_SOURCE_EQUIVALENCE = EXACT`

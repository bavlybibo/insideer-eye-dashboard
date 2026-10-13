# R13.2 — Design System Consolidation

Release line: `0.63.3-r13.3-design-responsive-accessibility`

R13.2 consolidates the accumulated presentation layers without changing product capability or Agent contracts.

## Source consolidation

- 104 CSS source files are reduced to two CSS entry artifacts under `src`: `src/app/globals.css` and `src/styles/design-system.css`.
- `globals.css` owns Tailwind/custom-variant entry concerns; `design-system.css` owns the product presentation cascade.
- Original source provenance is retained as comments in the consolidated stylesheet so future component-by-component extraction remains traceable.
- Legacy style directories are removed from the runtime source tree.

## Canonical tokens

R13.2 establishes a single canonical scale for spacing, radii, operational typography and shadows. Historical aliases resolve to these canonical tokens instead of maintaining independent visual values.

- Metadata text starts at 12 CSS px (`.75rem`).
- Radius aliases converge on `--radius-*`.
- Surface/floating shadow aliases converge on `--shadow-*`.
- Workspace spacing aliases converge on `--space-*` and bounded `clamp()` values.

## Cascade cleanup

- Product CSS contains zero `!important` declarations.
- Exact duplicate rule blocks are absent.
- Repeated same-context selector definitions from the accumulated generations are consolidated into one canonical rule per selector while preserving declaration order inside that canonical rule. The R13.2 audit prevents top-level selector duplication from returning.

## Gates

Run `npm run r13.2:design-system:audit`.

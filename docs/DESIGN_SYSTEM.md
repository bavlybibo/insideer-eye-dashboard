# Design system

The product uses one operational visual language: compact workspace headers, consistent spacing/typography, table-first operational data, focus-trapped drawers, saved/filter views, semantic truth states and a single status taxonomy.

R13.2 makes `src/styles/design-system.css` the canonical product presentation source. `src/app/globals.css` is only the global entrypoint for Tailwind, the unified design system and the custom dark variant. Historical source ownership is retained as provenance comments inside the consolidated file instead of remaining as 100+ runtime CSS modules.

Canonical scales are `--space-*`, `--radius-*`, `--font-*` and `--shadow-*`. Older aliases must resolve to those scales rather than introduce new independent values. Product CSS must not use `!important`, and operational metadata must not fall below the 12px metadata token.

Security decisions should visually separate observed evidence, analyst interpretation, provider state, authorization state and execution/verification receipts. Historical AI-origin evidence may retain an `ai` origin label for compatibility, but there is no active AI runtime surface.

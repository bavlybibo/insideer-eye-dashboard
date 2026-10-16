# Accessibility

INSIDEER EYE keeps keyboard and focus behavior as release gates across operational workspaces. The app shell has a skip link and main landmark, the unified design system owns a visible `:focus-visible` contract, reduced-motion and forced-colors modes are supported, and workbench shortcuts do not intercept active form fields.

Operational data tables use the shared DataTable primitive, which keeps semantic desktop table markup and supplies responsive card representations where a dedicated mobile queue is not already present. Explicit 9–11px UI typography is prohibited; the metadata floor is 12px.

The geographic reference globe is keyboard focusable, supports arrow-key rotation and `+`/`-` zoom, does not capture wheel scrolling, pauses animation when offscreen or hidden, and respects `prefers-reduced-motion`. Its label explicitly states that land dots are decorative geography rather than endpoint locations.

Platform Health and SOC operations use text-backed status labels; status must never depend on color alone. Drawers/dialogs keep managed focus. Product Closure regression should be reviewed at 100%, 125%, 150% and 200% browser scaling when a dependency-complete browser build is available.

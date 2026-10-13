# R13.3 — Responsive & Accessibility

Release line: `0.63.3-r13.3-design-responsive-accessibility`

## Responsive data surfaces

Native `<table>` markup is isolated to `src/components/ui/data-table.tsx`. Operational workspaces consume the shared DataTable primitive. DataTable provides a responsive mobile card representation by default, while complex Device and Incident queues can keep their dedicated mobile cards and use DataTable for the desktop surface.

## Typography and focus

- Explicit `text-[9px]`, `text-[10px]` and `text-[11px]` utilities are removed.
- Product CSS does not define 9–11px font sizes.
- The design system owns a global `:focus-visible` contract with a visible outline/ring.
- Reduced-motion behavior is defined globally.

## Geographic reference globe

The homepage globe is a geographic reference, not endpoint telemetry.

- Land dots are labeled as decorative geography, not endpoint locations.
- It no longer registers a wheel handler, so it does not capture page scroll.
- Pointer interaction uses vertical-pan-friendly touch behavior.
- Arrow keys rotate the globe and `+`/`-` zoom it.
- Auto-rotation stops for reduced-motion users, while offscreen, and while the document is hidden.
- Programmatic interaction help is attached through `aria-describedby`.

## Gates

Run `npm run r13.3:responsive-accessibility:audit`.

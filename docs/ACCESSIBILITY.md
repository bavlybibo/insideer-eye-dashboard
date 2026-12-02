# Accessibility

Accessibility is an engineering requirement. WCAG 2.2 AA is a design target, **not independently verified conformance or certification**. Report barriers privately through the repository owner; include component/version, platform, assistive technology, input method and a sanitized reproduction.

## Dashboard interfaces

The shared app shell implements a skip link and main landmark. Design-system controls own visible `:focus-visible` behavior; shared DataTable uses semantic desktop markup with responsive cards where needed. Reduced-motion and forced-colors paths exist. Status labels include text; geography decorations are explicitly labeled as decorative, not endpoint locations.

Drawers/dialogs must manage and restore focus. Keyboard shortcuts must not intercept active form fields. Errors need associated labels and meaningful announcements; async updates must not trap focus or announce secrets. A visual implementation or source audit does not establish behavior across every browser/screen reader.

## Review checklist

- Complete core flows with keyboard only; verify logical order, visible focus, escape/close and focus restoration.
- Use semantic controls and accessible names; expose state/disabled reasons without relying on hover or color alone.
- Check text and non-text contrast, forced colors and both themes. Avoid low-contrast metadata and arbitrary tiny type.
- Review narrow widths and 100%, 125%, 150%, 200% zoom; keep essential content available rather than hide it.
- Respect reduced motion and pause decorative animation. Do not make motion necessary to understand status.
- Check screen-reader headings, tables, form errors, live regions and dialogs with actual assistive technology.
- Distinguish empty, stale, unavailable, denied and completed states in text.

## Evidence and limits

The reviewed Windows preview includes local UI/source and viewport checks; it is not a cross-platform assistive-technology certification. Genuine second-user Windows, desktop-session variation, full screen-reader/keyboard acceptance and Linux desktop accessibility remain open. Documentation light/dark/mobile rendering checks concern these repository pages only.

[Current acceptance scope](readme/ENGINEERING_STATUS.md) · [Contributing](../CONTRIBUTING.md)

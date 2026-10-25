# R13.1 — Shell & Navigation

Release: `0.63.3-r13.1-shell-navigation`

R13.1 is the first UI/UX consolidation slice after R12. It changes shell composition and navigation only; it does not change the external Windows Agent protocol or enrollment contract.

## Employee shell boundary

- Employee sessions branch in `src/app/(platform)/layout.tsx` before `getShellData()` is called.
- Employee sessions render `EmployeeShell` instead of the SOC/IT `AppShell`.
- `EmployeeShell` does not render the operator Sidebar, Topbar, Context Navigation, Command Menu, Environment Selector, Provider Status, or SOC/IT workspace display controls.
- Employee navigation is derived from the same permission-aware workspace registry as the rest of the product, but is limited to employee-authorized destinations.

## `/profile` context

- `/profile` is now a canonical workspace under the `My workspace` product area.
- It no longer falls back to `Command` when context is resolved.
- Employee profile copy is employee-facing and raw tenant/organization/environment identifiers are omitted from the employee view.
- Operators can still reach their profile from the user menu without exposing Profile as an operator primary-navigation item.

## Role-aware operator navigation

- SOC analysts prioritize: Command → SOC → Assets → Operations → Administration.
- IT operators and IT administrators prioritize: Command → Operations → Assets → SOC → Administration.
- Super administrators retain the broad Command → SOC → Assets → Operations → Administration ordering.
- Command-palette search copy is role-specific instead of advertising one generic cross-product sentence to every role.

## Shell simplification

- Removed the duplicated `Recent focus` sidebar section and its persisted store state.
- Retained pinned/favorite workspaces.
- Removed the duplicate Command-K footer hint; the keyboard shortcut remains visible in the operator Topbar search surface.
- User-menu Settings is now permission-aware, preventing Employee users from being sent to an unauthorized Settings page.

## Validation

Executed in the source environment:

- R13.1 Shell & Navigation audit: **22/22 PASS**
- Unit tests: **23/23 PASS**
- R8 architecture audit: **27/27 PASS**
- R9 testing audit: **48/48 PASS**
- R10 source/repro audit: **41/41 PASS**
- R11 persistence audit: **37/37 PASS**
- R12 production runtime audit: **83/83 PASS**
- Full cumulative `npm run verify:quality`: **PASS**

A dependency-backed TypeScript/build promotion is still gated by the previously documented missing committed `package-lock.json`/`npm ci` environment. The modified R13.1 TypeScript/TSX files were syntax-transpiled successfully with the installed TypeScript compiler, and the cumulative source gates passed.

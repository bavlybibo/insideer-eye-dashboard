# Global UI and USB Review

## Status and scope

This review records the next product milestone only. It does not authorize a broad UI rewrite or new device-control semantics.

- Qualification runtime: authenticated local development Dashboard on Windows with the live FOX Agent.
- Browser matrix: 21 protected routes, 6 viewport widths (`1920`, `1728`, `1600`, `1440`, `1280`, `1024`), and both dark and light themes.
- Total reviewed combinations: 252.
- Result: no page-level horizontal overflow and no authentication fallback. Runtime defects found during review were repaired and rechecked separately.
- Protected routes reviewed: Overview, Incidents, Alerts/Detections, Detection Lab, Hunting, Exposure, Entity Graph, Devices, Users, Applications, Support, Endpoint Control/Remediation, Policies, Updates, Agents, Team, Identity & Access, Audit, Enterprise Platform/Data Fabric, Platform Health, and Settings.

## Responsive content-width and density system

The product should adopt one responsive workspace system instead of independently widening every panel:

1. Use the full available shell width for investigation, graph, fleet, detection, and evidence workspaces while retaining bounded reading widths for prose and forms.
2. Define reusable tracks for queue/detail workspaces: a compact queue, an elastic primary detail region, and an optional context rail. Collapse the context rail before narrowing the primary investigation surface.
3. Replace fixed maximum widths and repeated large gutters with breakpoint-aware shell gutters. Preserve a minimum readable gutter at `1024`; use recovered width for tables and detail panes above `1440`.
4. Reduce repeated vertical padding and nested surface framing in operational pages. Dense tables, filters, and evidence panels should expose more rows without reducing legibility.
5. Give tables explicit responsive column priorities. Keep identity, severity/state, owner, and recency visible; move secondary evidence into row expansion or the selected-item pane before clipping.

## Page findings

### Overview and incidents

- Overview has a clear semantic hierarchy in light mode, but the lower table/detail flow becomes long at `1024`.
- Incidents uses desktop width well and has the strongest queue/detail composition in the current product. Treat it as the reference for other high-density workspaces.

### Detections and Detection Lab

- Detection Lab underuses wide screens while the rule table and selected-rule detail remain constrained.
- At `1024`, lower-priority columns become visually clipped before the detail workflow has adapted.
- The proof pipeline should read as a compact ordered evidence sequence, not a succession of equally weighted cards.
- Recommended structure: priority-aware rule columns, an elastic selected-rule pane, and a collapsible evidence/configuration rail.

### Hunting, exposure, and entity graph

- Hunting remains coherent at `1024`, but its query form consumes too much vertical space before results.
- Exposure is readable, but the right side of the table becomes constrained at `1024`; apply column priorities and selected-row detail.
- Entity Graph produced a page approximately 16,700 pixels tall at `1024` because entity and evidence lists render without a bounded browsing model. Add pagination or windowing and collapsible detail groups while keeping graph provenance accessible.

### Endpoint and fleet surfaces

- Endpoint Control is usefully dense at desktop widths, but its three columns are too narrow and tall at `1440`. At `1024`, the stacked page grows to roughly 6,700 pixels.
- Agents is comparatively successful at `1024`; its dense table preserves scanning and should inform other fleet views.
- Devices, Users, Applications, Policies, Updates, Audit, Enterprise Platform, Platform Health, and Settings remain reachable and coherent, but share inconsistent page gutters, table column pressure, and vertical section spacing.

### Team

- The 51-person observed roster renders as tall two-column cards and reaches roughly 5,260 pixels at `1440`.
- The department rail ends well before the roster, leaving a large inactive right-side region.
- Replace the card-only primary representation with a dense roster or master-detail layout. Preserve observed operational identity, risk, department, device count, application/context, and the User 360 pivot.
- Team remains endpoint-observed identity and must not imply authoritative IAM ownership.

### Support and administration

- Support, Identity & Access, and Audit expose the required workflows, but their information density differs substantially from the stronger incident queue/detail pattern.
- Assignment, lifecycle, audit, and conversation context should remain simultaneously scannable on wide screens, with the least-used rail collapsing first.

## Theme and visual hierarchy

Light mode is intentionally designed and not merely an inversion. Dark mode is functional, but repeated navy surfaces flatten the distinction between shell, page, section, selected row, and detail pane.

The next milestone should centralize semantic tokens for:

- page background
- shell surface
- section surface
- elevated/detail surface
- interactive surface
- border and strong border
- primary, secondary, and muted text
- accent, selected, hover, and focus
- success, warning, danger, and information
- disabled content and controls

Status colors must remain semantic: green for healthy/success, amber for warning, red for danger/failure, and blue/cyan for information or selection. Remove page-local dark-only colors where they bypass the semantic token layer. Do not increase color variety simply to create separation; depth should come from restrained surface, border, and typography differences.

## Current USB/removable truth

### Agent inventory

The Windows Agent currently builds a real in-memory removable-device inventory from `Get-PnpDevice -PresentOnly`, bounded to 32 entries. The current model can report:

- privacy-safe SHA-256 device identity
- vendor ID and product ID when derivable
- friendly label when safely available
- device class
- storage/non-storage classification
- approved state
- connected state
- effective access
- last-seen time

Connect and disconnect telemetry exists. FOX retained six `usb_connected` and six `usb_removed` events in the reviewed database, with the latest event on 2026-10-04.

The authoritative in-memory device collection is not currently carried in the heartbeat or another Dashboard inventory contract. The Dashboard reconstructs `currentUsb` from transition history. Therefore the current UI cannot reliably answer **what is connected right now** after retention gaps, missed events, Agent restart, or delayed ingestion.

Fields not currently authoritative and therefore not to be invented:

- stable physical hub/port path
- first-observed time across durable history
- user/session attribution for every device observation
- authoritative hardware enabled/disabled state in the Dashboard inventory

### Current response support

Typed actions exist for:

- `restrict_usb_storage`
- `restore_usb_storage`
- `set_removable_read_only`
- `restore_removable_write_access`
- `disable_usb_device`
- `enable_usb_device`

Per-device disable/enable resolves a privacy-safe hash back to a present USB storage instance and uses `Disable-PnpDevice` or `Enable-PnpDevice` with protected rollback state. On FOX, local policy currently keeps `allowRemovableReadOnly` and `allowPerDeviceUsbControl` disabled. No destructive USB response was executed during this qualification.

The future response UI must bind each action to an authoritative selected device or endpoint storage scope and show readiness, target, impact, reason, permission, policy, receipt, terminal result, verification, and rollback. History must be separate from the current connected-device inventory.

### Minimum compatible policy model

Do not claim enforcement until the local provider and effective central policy both permit it. The minimum compatible model is:

- endpoint-scoped `ALLOW`, `DENY`, or `READ_ONLY` for removable storage
- allowlist or denylist by privacy-safe device identity
- device-specific policy where the provider resolves that identity safely
- class-based restrictions only for classes the provider can distinguish without endangering input or critical system devices
- explicit business scope and endpoint scope
- effective-policy output that separates configured, locally eligible, provider-ready, enforced, and rollback-ready states

### Physical USB port control

**REQUIRES NEW PROVIDER.**

The current provider does not expose a stable, authoritative hub/port/location contract and does not implement safe physical-port enforcement. A product action labelled “Disable port” would be misleading and could disable keyboards, mice, hubs, or other critical devices. Retain device-level and storage-level controls. Introduce physical-port control only with a provider that proves stable location identity, critical-device exclusions, post-action verification, and fail-safe rollback.

## Recommended next milestone

`A2D3.2 GLOBAL PRODUCT SURFACE + USB DEVICE CONTROL`

Scope it to the shared responsive density system, semantic theme hierarchy, Team and Detection Lab restructuring, bounded Entity Graph evidence browsing, an authoritative current removable-device inventory contract, and policy/provider readiness presentation. Keep physical-port enforcement out of scope until a safe provider exists.

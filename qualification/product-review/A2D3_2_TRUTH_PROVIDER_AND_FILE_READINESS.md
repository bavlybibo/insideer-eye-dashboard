# A2D3.2 Truth, Provider, and File Readiness

## USB contract

`UsbDeviceInventoryV1` is the authoritative current-state contract. It is carried in heartbeat schema `1.3`, bounded to 32 privacy-safe device records, and sourced from the existing Windows device-inventory reconciliation provider.

| Field | Truth class | Provider |
| --- | --- | --- |
| Device hash, VID, PID, label, class, storage classification | AUTHORITATIVE_CURRENT_STATE | Windows device inventory |
| Connected, approved, effective access, last seen | AUTHORITATIVE_CURRENT_STATE | Agent reconciled state and current policy |
| Connect and remove events | AUTHORITATIVE_EVENT_HISTORY | USB telemetry event stream |
| Removable file transfer | CORRELATED | Filesystem observation plus removable boundary metadata |
| Physical port, first-ever observation, user attribution, hardware-enabled state | UNAVAILABLE | No authoritative provider |

Current UI state must come only from `UsbDeviceInventoryV1` when available. Event history is never promoted into connected-now state.

## USB policy and response

The existing policy/provider path supports endpoint-scoped USB storage restriction, removable read-only, approved-device hashes, unknown-storage blocking, and per-device enable/disable. The UI keeps `CONFIGURED`, `ELIGIBLE`, `PROVIDER_READY`, `ENFORCED`, `VERIFIED`, and `ROLLBACK_READY` distinct.

Explicitly unavailable in A2D3.2: stable physical-port identity/control, a separate device denylist contract, arbitrary class rules beyond the provider's safe storage classification, and user-attributed device connection.

## File readiness only

Existing exact and bounded capabilities:

- provider-observed create, modify, rename/move, and delete metadata;
- privacy-safe path/hash metadata where supplied;
- bounded process/session temporal context;
- removable-boundary transfer correlation;
- local quarantine, restore, hash block/unblock, and metadata-only forensic collection.

Not authoritative and not implemented as a new engine in A2D3.2:

- universal source-file to destination-file copy causality;
- human copy/paste attribution;
- broad content inspection or DLP classification;
- raw file, clipboard, message, screen, or keystroke collection;
- complete historical filesystem state.

Any later file-policy milestone requires a separately approved versioned policy contract, provider eligibility model, enforcement receipts, rollback semantics, and live qualification. A2D3.2 does not widen those boundaries.

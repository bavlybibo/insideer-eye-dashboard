# A2D6-L1 contract guard stop

State: BLOCKED_CONTRACT_AUTHORITY_DECISION_REQUIRED.

Phase 19 requires stopping before an unapproved authority change. Direct current-validator testing exposes a false compatibility premise in A2D6.1. No product source or contract was edited.

| Field | Current SessionPresenceV1 acceptance | Linux 0.1.1 output |
| --- | --- | --- |
| provider | windows_scm_wts literal | linux_logind |
| providerState | native_event_reconciled or reconciled | observed |
| sessionType | console, rdp, other | raw logind type, including tty |

Evidence: current Dashboard src/schemas/agent-session-presence.schema.ts lines 8, 13, 14; src/types/agent-control-plane/heartbeat.ts lines 152, 167, 168; Windows contracts/session-presence-v1.json; Linux source/insideer-linux-agent/src/runtime.rs map_session_presence_v1.

The strict session validator is embedded in heartbeat.sessionPresence. A numeric Linux session with these values rejects the entire heartbeat. Empty arrays can conceal the incompatibility; HTTP heartbeat success is insufficient proof.

Executed Node v24.15.0 against the actual accepted Dashboard Zod validator. A Windows console/reconciled/windows_scm_wts positive control passes. Linux tty/observed/linux_logind fails at all three fields. This is deterministic schema evidence, not live Linux qualification.

A2D6.1 incorrectly classified V1 as Linux-compatible and described tty/graphical support. Current V1 does not provide that support. Its read-only integration readiness is suspended pending this exact contract decision. Numeric IDs and the 128-record bound are not the only limitations.

Required decision: explicitly approve a strict additive Linux V1 provider branch and defined logind state/type mapping under Authority 1.4, or require an authority revision. The mismatch alone does not prove a version bump is mandatory: that classification requires explicit authority review. Do not silently widen literals, relabel Linux as Windows, omit all sessions to fake success, or introduce Session V2.

An additive proposal could retain the Windows branch exactly, use linux_logind with reconciled provider proof, map tty/graphical to other with completeness detail, and map raw connection states explicitly. Linux remote does not imply RDP. None of this is approved or implemented by this stop report.

Dedicated branch: integration/a2d6-linux-readonly. Worktree: C:/Users/PC/Downloads/insideer-eye-dashboard-a2d6-l1-2026-10-23. HEAD: 8e6f747059864e439b18af38bc84b2fd008630d8, descendant of accepted runtime f0fba6d0bb94d4e714214ee6d43c083caf20c982 and evidence 6a44acf3441757d2e82742c01c58cec79b1768b1.

Linux was not imported, modified, built or enrolled. Windows, main, snapshots, accepted Dashboard runtime and database remain unchanged. Only this report, final report and sanitized validator readback are added. No checkpoint/release tag is created.

Ubuntu 24.04.4 WSL was inspected read-only; PID 1 is WSL init rather than systemd. Docker is stopped. Neither establishes supported live/package/distro proof.

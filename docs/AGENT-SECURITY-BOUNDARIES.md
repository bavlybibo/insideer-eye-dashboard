# Agent security boundaries

The active endpoint contract targets Native Agent `0.20.0-beta.5` through explicit capability negotiation. Version strings are descriptive metadata, not authorization.

The Dashboard accepts only typed, bounded endpoint actions. Agent 0.19.1 native self-healing is limited to `flush_dns`, `restart_spooler`, `restart_windows_audio`, `restart_explorer` and `refresh_policy`. Patch/software actions remain provider-bound and a `verified`/`completed` result requires `providerAttested=true`. No generic shell or arbitrary executable payload is introduced.

Local Technician Mode is device-scoped, capability-scoped and time-bounded. The Dashboard fails closed on approval unless the Ed25519 command-trust signing key is configured; a grant cannot exceed the exact capabilities requested by the endpoint.

Attended support retains separate View, Control and Elevated consent. Live frames are accepted only while the session is active and the visible employee banner is asserted. Mouse/keyboard events require Control/Elevated access plus provider capability; typed IT actions are server-enforced against the Agent access-level matrix. Pause/end removes the latest frame and cancels pending provider events.

Policy-triggered visual evidence is limited to authenticated High/Critical JPEG snapshots with digest verification and finite retention. This does not authorize passive or continuous screen recording. The Dashboard still prohibits keylogging, clipboard-content collection, packet payload capture, raw file-content collection, arbitrary PowerShell/shell and unrestricted file retrieval.

# INSIDEER EYE Contract Authority Snapshot

This directory is a **portable protocol snapshot**, not a shared runtime dependency.
The Agent and Dashboard are independently deployable products and each ships an identical
copy of this snapshot.

Authority version: **1.3**  
Snapshot: **insideer-eye-contract-authority-2026-09-p2.1**  
Bundle SHA-256: **17072c1b2953c3dc2bf72e234364e7dbc746a85c41d37a232ec90b8f2254c30c**

RC15/P2.1 adds `connected-experience.json`: `support-delta-v2`, authority-bound heartbeat
receipts, stable logical-operation correlation, request-per-attempt tracing, cursor continuity,
and full-scope multi-tenant isolation. `support-wait-v1` remains an additive compatibility
fallback for older Agents.

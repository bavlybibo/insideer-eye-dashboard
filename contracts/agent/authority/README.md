# INSIDEER EYE Contract Authority Snapshot

This directory is a **portable protocol snapshot**, not a shared runtime dependency.
The Agent and Dashboard are independently deployable products and each ships an identical copy of this snapshot.

Authority version: **1.5**

Snapshot: **insideer-eye-contract-authority-2026-10-a2d6-l1a**
Bundle SHA-256: **ab068641d2e107999881bd08e6787dad75042187ce0fd5bc74679eb909076c46**

RC19 Phase 5 upgrades operational truth to schema 1.1 with explicit provenance and receipt references, prefers `authority-bound-v2` heartbeat receipts with bounded expiry while preserving v1 compatibility, and introduces `policy-authority-bound-v1` exact-content policy receipt binding. Correlation remains workflow linkage only and never establishes provenance.

A2D6-L1A adds the strict linux_logind/observed branch to SessionPresenceV1 while preserving the exact Windows branch. Heartbeat remains 1.3. Authority 1.4 does not accept Linux session presence. Session completeness remains bounded through existing sensor quality; Linux commands remain disabled.

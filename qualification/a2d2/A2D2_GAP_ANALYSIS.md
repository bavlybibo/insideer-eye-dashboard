# A2D2 bidirectional Agent and Dashboard gap analysis

## Authority and method

- Immutable Agent source: RC19 7R8 H6, Agent `0.20.0-beta.3`, candidate core `7ceab24b6a3d490e5e8d502a4339b66d8ab51286a04ec14dfc2ec714ab2f3221`.
- Exact H13 package qualification retained from Q1: ZIP SHA-256 `34bb06d561d7ef5482542748fbf7b1524ea7da53918d969a1522a163c01846af`.
- Contract Authority: 1.4, bundle SHA-256 `5283a1c00f40d549602d1de391e71cff1312b3091373f1717e660c9fe1e40f8c`.
- Dashboard baseline: post-IAM-C `0.63.3-r13.5-product-language-states`.
- H6/H13 is read-only. Source/static/native package qualification is not live enrolled-endpoint proof.
- The feature matrix is `contracts/agent-dashboard-feature-parity-v1.json`. Each row separates implementation, exposure, and `live_proof_state`.

## Pre-implementation classification

### P0: implemented capability not meaningfully accessible

1. `registry_persistence_change` is accepted, scoped, persisted, and exposed by `/api/agents/[agentId]/observations?kind=registry`, but Endpoint Control has no Registry tab and the client observation union rejects `registry`.
2. Fleet sensor coverage renders six capability IDs although the canonical Agent catalog contains ten. Registry, foreground, clipboard, and removable-transfer health are absent from fleet-level degradation review.

### P1: result, verification, or provenance is incomplete in UI

1. Endpoint Control exposes all 23 typed commands in domain locations, but its feedback retains only command ID, type, and current state. Immutable transitions, execution receipt, target verification, rollback availability, audit reference, and evidence hash are present behind the command API but not shown there.
2. The generic Agent Activity classification treats registry, foreground, clipboard, removable-storage, and listener observations as health. The data remains visible, but its category provenance is misleading.
3. `restart_agent` reports that restart was scheduled and backend-verifies that receipt. A later heartbeat can prove control-plane return because heartbeats are append-only, but the command detail API/UI does not currently derive or display that post-command heartbeat. Command acceptance or a scheduled result alone must not be called restart success.

### P2: valid product requirement, missing Agent/server contract

1. Authoritative user/session presence is absent. Process `sessionId` and foreground observations do not establish logged-on, active, locked, unlocked, console, RDP, logon, logoff, or disconnect state.
2. Exact file copy lineage is absent. Current filesystem events and removable correlation do not prove `source file -> copy/move operation -> destination file`.
3. Human copy/paste is absent by design. Clipboard telemetry is change/format/process metadata and contains no content or exact causal linkage to a destination.
4. Server-owned Agent management metadata is absent. Immutable Agent/device identity, enrollment owner, department, and site exist; display name, alias, tags, notes, business owner, and criticality do not have a separate mutable authority object.
5. Safe service stop/start is absent. `restart_agent`, credential revoke, decommission, and uninstall are distinct and must not be represented as stop/start.
6. Broad high-impact fleet bulk response is absent. Existing command creation is individually scoped and governed.

These require a new Agent/server development candidate or a separately approved server metadata contract. They are not H6 changes in A2D2.

### P3: intentional privacy or evidence boundary

- No raw command line, keystrokes, clipboard content, window/document title, browser URL, screen content, packet payload, raw USB serial, arbitrary registry value, raw file content, or complete browsing history.
- Foreground samples are not promoted to complete application-use history.
- Removable/file temporal correlation is not exact copy/paste causality.
- Provider media authority remains separate from Agent enrollment capability.

## Mandatory requirement answers

1. **All current processes:** Yes, as paged bounded reconciliation for the selected endpoint. It is not a perfect instantaneous OS inventory.
2. **Process history:** Yes, as a separate paged event-history view.
3. **Active/logged-on/locked session:** No. The missing Agent capability is a typed Windows session-presence provider and canonical logon/lock/session-transition contract.
4. **Current foreground application:** Yes when the interactive provider reports it: process identity, PID, session association where present, focus timing, source, and freshness only.
5. **Application usage history:** Partial by design. Foreground transitions and process events form a bounded observed timeline; they are not complete user application history.
6. **Exact file copy, source to destination:** No. File events and correlation do not carry authoritative paired source/destination lineage.
7. **Human Copy/Paste:** No. Clipboard content is intentionally excluded and clipboard change metadata does not establish a person, copied object, or destination.
8. **Removable file movement correlation:** Yes, as `CORRELATED`/observed boundary evidence, never exact causal copy proof.
9. **USB connect/remove and state:** Yes, with hashed identifiers, physical/storage composition, and governed storage/read-only/device controls where advertised.
10. **Process-attributed network connections:** Yes, including connection/listener, endpoints, protocol, direction, scope, timestamp, and process identity where supplied. No packets.
11. **Registry persistence activity:** Backend yes; pre-change UI no. This is P0 and will receive a dedicated Endpoint Control surface.
12. **Restart and prove return:** Restart can be governed and Agent receipt verification exists. Pre-change post-restart heartbeat proof is missing from the command UI/API and is P1.
13. **Edit display metadata without identity mutation:** No. A separate server-owned metadata object is a P2 requirement.
14. **Alias/name/tags/business ownership:** No authoritative editable model exists; P2.
15. **All 23 commands discoverable and operable:** Yes in domain groups across Endpoint Control/Agent Commands, capability-, policy-, permission-, approval-, freshness-, and exact-target-gated. This remains live-unverified without an enrolled disposable endpoint.
16. **Results and verification visible:** Agent Commands shows lifecycle and evidence presence; Endpoint Control pre-change does not show receipt detail or immutable transitions. P1.
17. **Remote support end to end:** Source/API/UI chain exists for request, consent, provider capability, view/control/JIT, pause/resume/end, expiry/revocation, and receipts. It is `LIVE_UNVERIFIED` without an attended provider session.
18. **Privacy limits visible:** Yes on Sensors, Privacy, Endpoint Control foreground/clipboard/files/network/registry, and Support. A2D2 must retain unavailable/not-collected/not-supported distinctions.
19. **Backend features invisible in Dashboard:** Before repair, registry observations and four fleet sensor families. No other source-backed P0 found in the 40-capability, 23-command, 10-sensor, five-provider sweep.
20. **Dashboard features unsupported by Agent/backend:** No actionable UI-only claim is accepted as authoritative. Session presence, exact file lineage, human copy/paste, editable Agent metadata, stop/start, and bulk response are explicitly unsupported or partial rather than rendered as controls.

## Implementation boundary

A2D2 will close only the listed P0/P1 items in Dashboard source. No `DetectionEvidenceV1`, Agent, H6/H13, backend command semantics, privacy boundary, or IAM authority is changed. All source-complete rows remain `LIVE_UNVERIFIED` until a disposable enrolled H13 endpoint and, for remote support, an attended provider session produce retained evidence.

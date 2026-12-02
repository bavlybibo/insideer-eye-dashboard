# Agent control-plane integration

The Dashboard integrates with a **separate Agent product** through the versioned `agent-control-v1` API under `/api/agent/v1`. Native Agent `0.20.0-beta.5` remains the current external Windows baseline for this Dashboard release.

A1 removes all endpoint implementation source from the Dashboard repository. Rust/Cargo source, Windows Service/Companion implementation, Agent installers, signing and updater logic belong exclusively to the external Agent product. The Dashboard ships only control-plane implementation and machine-readable contract metadata in `contracts/agent/`.

Enrollment creates a short-lived authenticated identity and records the Agent's explicit advertised capability set. Heartbeat may update that set only when the capability field is explicitly present: omitted preserves the enrolled set, while an explicit empty array revokes it. Version strings never grant capabilities.

Governed response requires RBAC + exact tenant/org/environment scope + policy/approval + the current advertised endpoint capability. Endpoint Operations uses the same rule: typed self-healing requires `typed_self_healing_v1`, patch work requires `patch_provider_contract_v1`, and software work requires `software_provider_contract_v1`. Provider-required work is never represented as verified without provider attestation.

Agent `aiGovernance` is endpoint application/data-governance evidence and policy only. It does not restore a generic Dashboard AI runtime or autonomous decision authority. Evidence collection remains bounded and policy-triggered rather than continuous capture.

Older Agent 0.9.1 and 0.14.5 behavior remains regression-tested only at the API/database compatibility layer. New product behavior must not branch on `version >= ...`; capability negotiation is authoritative.

R7 introduced a richer Service Desk lifecycle. The Dashboard boundary is ready for a separate A2 Agent compatibility release that can present the new employee-facing lifecycle/SLA fields without importing Agent source back into this repository.

## Windows and Linux development targets

The enrolled OS selects target metadata: `AGENT_LATEST_VERSION` retains the Windows baseline; `AGENT_LATEST_LINUX_VERSION` defaults to the documented Linux source baseline `0.38.0`. Neither version value authorizes actions, establishes a signed catalog entry or proves native qualification. Mixed-fleet summaries retain the legacy Windows scalar for older clients and expose `latestStableVersions` for explicit platform targets. Linux-only summaries use the Linux target.

Linux is an existing development API target and now appears alongside Windows in enrollment options. Its bootstrap text uses the actual CLI and a placeholder config path; configure an independent private non-root installation before running it. Enrollment and heartbeat reject OS-incompatible native provider claims using the stored enrolled OS. Unknown capabilities remain schema-invalid. Linux-specific metadata is not a promise of provider availability or broad OS enforcement. Current Kali native/service acceptance and simultaneous Windows/Linux operation are still unverified. No migration, role, grant or credential change is part of this source correction.

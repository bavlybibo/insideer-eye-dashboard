# External Native Agent integration

The active endpoint baseline is the **separate Agent product** `0.20.0-beta.3`. The Dashboard uses explicit capability negotiation rather than treating a version number as permission. No Rust/Cargo endpoint source or Agent Windows binary is bundled in the Dashboard after A1.

## Live truth

- Enrollment, heartbeat, telemetry, policy and command receipts are PostgreSQL-backed and tenant/org/environment scoped.
- Endpoint identity remains separate from authoritative IAM identity until linked.
- Support starts View-only; Control and JIT elevation require separate employee consent and Dashboard step-up policy.
- The attended provider reports runtime capability truth; an authorized session never implies pixels/input capability on its own.
- Patch/software provider success is never inferred from request acceptance; provider attestation and later remediation verification remain distinct truths.
- The Agent's Windows Service, Employee Companion, sensors, updater, code signing and packaging are delivered from the separate Agent release.

Machine-readable integration posture is under `contracts/agent/`. Historical Agent 0.9.1/0.14.5 material is compatibility history only and is not endpoint implementation source.

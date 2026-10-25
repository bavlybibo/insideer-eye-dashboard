# Dashboard ↔ Agent Protocol Compatibility — Closure Pass 5

The current conceptual contract is `SECURITY_POSTURE_CONTRACT.json` (`insideer-eye-security-posture-v1`).

- Agent control protocol: `agent-control-v1`.
- Production Agent authentication source model: `mtls-proxy`.
- Legacy bearer: explicit compatibility mode only; never automatic fallback.
- Session Bridge protocol: v2.
- Session Bridge process provenance: SYSTEM-launched ephemeral one-action process.
- Production Session Bridge deployment: disabled pending Windows target compilation and native qualification.
- Session action acknowledgement: interactive-process execution report, not Control Plane verification.

Old messages/configuration are not silently reinterpreted as v2 security semantics. Unsupported protocol/security modes must fail explicitly.

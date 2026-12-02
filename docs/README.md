# INSIDEER EYE Documentation

## Current product entrypoints

[Latest preview onboarding](readme/ONBOARDING.md) · [Shared architecture](readme/ARCHITECTURE.md) · [Current evidence and source lineage](readme/ENGINEERING_STATUS.md) · [Product views](readme/VISUALS.md). Historical sections below describe their original source snapshots.

The source tree keeps current operational documentation here and uses the root `CHANGELOG.md` as the canonical cumulative release history. Standalone historical release reports/verifiers are generated artifacts, not maintained source files.

## Start here

- [Live Native Agent 0.20.0-beta.3 integration](LIVE-NATIVE-AGENT.md)
- [Agent control-plane integration](AGENT-CONTROL-PLANE-INTEGRATION.md)
- [Agent security boundaries](AGENT-SECURITY-BOUNDARIES.md)
- [Enterprise Security Closure 0.63](ENTERPRISE-SECURITY-CLOSURE-0.63.md)
- [Database tenancy classification 0.63](DATABASE-TENANCY-CLASSIFICATION-0.63.md)
- [Open Data Fabric 0.62](OPEN-DATA-FABRIC.md)
- [Exposure → Remediation 0.61](EXPOSURE-REMEDIATION-0.61.md)
- [Endpoint remediation provider contract](ENDPOINT-REMEDIATION-PROVIDER-CONTRACT-0.60.md)
- [Deployment](DEPLOYMENT.md)
- [Architecture](ARCHITECTURE.md)
- [Security model](SECURITY_MODEL.md)
- [Privacy model](PRIVACY_MODEL.md)
- [Validation](VALIDATION.md)
- [Agent API v1](AGENT-API-V1.md)

Agent 0.9.1/0.14.5 material is compatibility history only. After A1, the Dashboard contains no endpoint Agent source; the active product contract is capability-negotiated against the separate Agent `0.20.0-beta.3` and never uses version strings as authorization.

- [Testing](./TESTING.md) — R9 unit, PostgreSQL integration and browser E2E execution/safety model.

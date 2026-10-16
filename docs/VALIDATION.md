# Validation

A release is not production-approved because source audits pass. INSIDEER EYE uses layered gates: repository/codebase/static/OpenAPI audits; retained P0/P1/P2/UX/Graph/IAM/Agent/domain regressions; release-specific hardening audit; dependency-backed TypeScript/Next.js build; Docker/runtime/database verification; and live enterprise evidence where required.

0.63.1 adds `enterprise-ga-hardening-audit.mjs` to prove dormant runtime surfaces are removed, provider/scheduler configuration is canonical, Platform Health routing is not shadowed, OpenAPI matches active routes, and current docs/source remain clean.

The source tree intentionally does not fabricate a package lock. If `package-lock.json` is absent, the generic verifier creates it from the configured reachable npm registry before the dependency-backed build. Reproducibility remains pending until that succeeds on the deployment machine.

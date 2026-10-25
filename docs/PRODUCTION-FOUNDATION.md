# Production foundation — 0.42.0

The bundled local deployment is designed for loopback evaluation and staged Agent integration. It uses PostgreSQL persistence, local administrator authentication, origin checks for browser mutations, distributed login throttling, structured audit records, provider egress restrictions, and a strict Agent API contract.

Before remote or organizational deployment, add:

- HTTPS and secure session cookies;
- managed secrets and database credentials;
- a trusted reverse proxy configuration;
- backups and restore testing;
- centralized logs, metrics, and tracing;
- code signing and controlled Agent distribution;
- certificate-based Agent identity if required by policy;
- external provider adapters for non-Agent product domains;
- tenant-specific authorization review and penetration testing.

The Native Agent does not implement a general-purpose remote execution channel. Command behavior remains constrained to the fixed allowlist documented in `LIVE-NATIVE-AGENT.md`.

# Security Model

## Authentication

- Session cookies are opaque random tokens.
- Only token hashes are stored.
- Sessions expire and can be revoked.
- Cookies are HTTP-only, SameSite=Lax, and Secure in production.
- Demo authentication is disabled automatically in production.
- Demo passwords are no longer returned by an API response.
- Local production accounts use scrypt hashes from environment configuration.
- OIDC configuration is environment-driven; the live callback remains an integration task.

## Login abuse controls

A bounded in-process limiter provides local protection and progressive lockout. Production multi-instance deployments must replace it with a shared Redis or database-backed limiter.

## Collector authentication

Collector bearer tokens are stored as SHA-256 hashes in configuration and bound to one tenant, organization and environment. Payload scope must match the registration.

## Authorization

Human response transitions enforce existing RBAC server-side. Approval and execution permissions are separate.

## Input and privacy safety

Telemetry uses strict Zod validation. Keystrokes, screenshot content, message content and raw file content are rejected. File paths are represented by hashes and restricted filenames are minimized.

## Known security limitations

- OIDC callback, MFA ceremony and distributed rate limiting are not complete.
- Command signing and native agent certificate enrollment remain external-agent work.
- PostgreSQL row-level security is recommended as an additional defense-in-depth layer.

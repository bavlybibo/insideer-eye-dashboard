# Security Policy

## Development Status

INSIDEER EYE Dashboard is private, pre-release software. This repository snapshot is not a public release and does not establish a general-availability support commitment.

## Reporting a Vulnerability

Report suspected vulnerabilities privately to the repository owner through the private GitHub repository or another owner-approved private channel. No public security email address is currently designated.

Do not place exploit details, credentials, tenant or endpoint identifiers, customer information, database data, access tokens, cookies, private keys, raw qualification evidence, or sensitive screenshots in a public issue or discussion. Provide the smallest sanitized reproduction that preserves the finding.

## Secret Handling

Never commit env files, OIDC or SCIM secrets, break-glass passwords, session cookies, collector or scheduler tokens, database credentials, Agent enrollment material, command-signing private keys, runtime exports, or database dumps. The example environment files contain variable names and placeholders only.

If a secret is found in Git history, stop distribution and report it privately. Rotate the secret and prepare a controlled history-repair plan; deleting the current file is not sufficient.

## Security Boundary

Source CI validates application, contract, and build gates. Production readiness additionally depends on deployment-specific identity-provider trust, least-privilege PostgreSQL roles and RLS, encrypted secret management, backup/restore evidence, TLS, proxy trust, and operational monitoring.


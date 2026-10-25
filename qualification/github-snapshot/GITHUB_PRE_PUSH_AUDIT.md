# GITHUB PRE-PUSH AUDIT

Date: 2026-10-13

## Decision

`PUSH_ALLOWED = NO`

The Dashboard source is locally hardened for a future private snapshot, but the
post-lockfile authoritative production image build did not complete. GitHub repository
creation is also unavailable because the GitHub CLI/authenticated owner context is not
present on this workstation. No remote, commit, tag, release, or GitHub repository was
created.

## Repository identity

- Repository state: new local repository, no commits and no prior Git history
- Intended repository name: `insideer-eye-dashboard`
- Intended visibility: private
- Intended default branch: `main`
- GitHub owner: unresolved; authenticated GitHub context required
- Remote: none
- Snapshot tag: not created

## Safe inclusion inventory

- Eligible source files after this audit: 1,318
- Eligible source bytes: approximately 7.3 MB
- Ignored generated/dependency/runtime artifacts: 18,178 files
- Included local environment files, logs, build output, browser output, archives,
  private-key files, databases, and runtime credentials: 0
- Forty-nine included `.sql` files are version-controlled migrations and role-grant
  source, not database dumps or exported runtime data.

## Secret and path scan

- Qualification plaintext secret matches: 0
- Private-key header matches: 0
- GitHub token signature matches: 0
- AWS access-key signature matches: 0
- Slack token signature matches: 0
- JWT signature matches: 0
- Credential assignment matches: 0
- Database dump/export files: 0
- Prior-history secret scan: 0 commits; no prior history exists
- Included developer-profile path matches: 0

## Documentation and CI

- Professional README: present
- Security policy: present
- Contributing guide: present
- Repository attributes/editor settings: present
- Example environment file is explicitly classified as non-secret configuration
- Dashboard quality CI: present, including the exact Docker production-build gate
- Runtime contract: Node.js 22.16.0 and npm 10.9.2

## Local gates

- Unit tests: PASS (236/236)
- TypeScript check: PASS
- Quality/source audits: PASS
- Lockfile check: PASS
- `npm audit` after bounded transitive lock updates: PASS (0 vulnerabilities)
- Exact Node 22.16.0/npm 10.9.2 Docker validation: source, unit, quality, runtime,
  configuration, and prebuild gates PASS
- Exact post-lockfile production build: FAIL; the Next.js build worker exited with
  `SIGSEGV`, Docker returned an EOF, and the Docker Desktop daemon stopped while the
  system drive was full
- Remote-clone qualification: NOT RUN

## Dependency changes

Only transitive lockfile entries were updated:

- `sharp`: 0.35.4 to 0.35.5
- `source-map-js`: 1.2.1 to 1.2.2
- `package.json`: unchanged
- Resulting npm vulnerability count: 0

## Offline lockfile attempt

An offline cache-only dependency attempt stopped because a required package was not available in the local npm cache. The raw command output is retained outside source control and is excluded by the narrow qualification-attempt ignore rule.

## Blocking conditions

1. The authoritative post-lockfile production image build did not complete.
2. Docker Desktop did not become ready during a controlled post-cleanup restart, so an
   exact rerun is not available in this session.
3. GitHub CLI/authenticated owner context is unavailable.

The Dashboard must not be represented as a safe GitHub snapshot until the exact build
passes and the private remote is qualified from a fresh clone.

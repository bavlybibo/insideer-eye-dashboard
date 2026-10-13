# IAM-B.1 qualification

## Verdict

**PASS**

IAM-B.1 closes the mature OIDC verifier blocker and qualifies target compatibility enforcement without changing the default authority. The runtime remains `LEGACY` by default. Explicit `TARGET` mode is fail closed and retains the legacy-denial veto.

## Qualification matrix

| Control | Result | Evidence |
| --- | --- | --- |
| Migrations `001`-`044` | PASS | PostgreSQL 16.14 isolated qualification databases |
| Migration 044 clean install and upgrade | PASS | Clean application through 044 plus 043-to-044 upgrade with existing receipt readability |
| Legacy-role parity | PASS | 1,440 comparisons; zero differences |
| Qualification-principal parity | PASS | 2,304 comparisons; zero allow expansion and zero deny regression |
| Active development clone parity | PASS | 288 comparisons; zero differences; source database read only |
| Protected pages | PASS | 39/39 exact server-side permission checks |
| Protected API boundary | PASS | 176/176 method handlers across 138 files; zero gaps |
| RLS | PASS | `NOSUPERUSER NOBYPASSRLS` runtime, FORCE RLS, exact scope isolation |
| Decision receipts | PASS | Bounded authentication context; runtime insert allowed; update/delete denied |
| Session invalidation and races | PASS | Revision invalidation and bounded race matrix fail closed |
| OIDC verifier | PASS | Exact-pinned `jose` 6.2.12 and adversarial verifier matrix |
| OIDC authority isolation | PASS | Exact provider/issuer/subject binding; no email or role-claim authority |
| SCIM, break-glass, and service principals | PASS | Authority boundaries and lifecycle controls qualified |
| Target compatibility truth table | PASS | Real `/api/users` and `/users` boundaries: ALLOW/ALLOW allows; all other combinations deny |
| Agent/H13 boundary | PASS | No Agent code or contracts changed |

## Final validation record

- Exact runtime: Node.js `22.16.0`, npm `10.9.2`, Next.js `16.3.8`.
- Focused IAM-B.1 tests: 25/25 unit and 11/11 PostgreSQL integration.
- Full suites: 208/208 unit and 42/42 PostgreSQL integration.
- Quality, typecheck, lockfile, implementation audit, OIDC audit, and production build: PASS.
- Production build generated 127/127 static pages; npm audit reports zero vulnerabilities.
- Canonical image: `insideer-eye-dashboard:iam-b1-target-ready-20261001`.
- Image/repository digest: `sha256:0746c5f145928de273249b0f7d77b6a24055c1ea8ea2edbe2a8836e192c15875`.
- Image size: 234,948,838 bytes.

## Threat closure

Exact catalog IDs and foreign keys reject wildcard or unknown permissions. Composite tenant keys and forced RLS reject cross-scope references. Target identity lookup rejects email fallback and claim-derived assignments. Revision binding closes stale-session authority. Append-only grants prevent receipt rewriting. The explicit target conjunction prevents target-only expansion and target-denial bypass.

## Release report

- Final IAM-B.1 state: `PASS`
- Implementation state: `TARGET_ENFORCEMENT_READY`
- Default runtime authority: `LEGACY`
- Qualified modes: `SHADOW`, `TARGET_COMPATIBILITY`
- Target enabled by default: `false`
- OIDC mature-library condition: `CLOSED`
- Existing security semantics preserved: `YES`
- Ready for IAM-C: `YES`

Ready for IAM-C: `YES`


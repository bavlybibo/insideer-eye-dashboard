# A2D5 P1 Production Candidate

Date: 2026-10-18  
State: QUALIFICATION IN PROGRESS

## Candidate authority

The final candidate identity is generated only after the local P1 commit. It
binds Dashboard and Agent commits and trees, sorted source-manifest hashes,
lockfiles, Dockerfile/base image, migration head, contract authority, image and
package hashes, SBOM hashes, toolchains, and qualification result.

## Acceptance boundary

The supported target is a single-node Dashboard/PostgreSQL topology with
external production TLS, identity, secret, backup, and signing authorities.
Bundled Compose is qualification infrastructure, not production orchestration.
No HA, hardware-bound TLS, kernel enforcement, or production deployment claim is
made.

External trusted code-signing credentials are unavailable in this environment,
so a locally qualified software candidate cannot become a signed production
distribution. Native destructive installer lifecycle gates also remain
`BLOCKED_SAFE_HOST_REQUIRED` when no disposable Windows host exists.

`SOFTWARE_PRODUCTION_CANDIDATE_QUALIFIED: PENDING`

`SIGNED_PRODUCTION_DISTRIBUTION_READY: NO`

`PRODUCTION_DEPLOYMENT_AUTHORIZED: NO`

`READY_FOR_IAM-C.1: NO`


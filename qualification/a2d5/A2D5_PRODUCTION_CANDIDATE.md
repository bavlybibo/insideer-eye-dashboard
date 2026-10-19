# A2D5 P1 Production Candidate

Date: 2026-10-19
State: PARTIAL

## Qualified technical evidence

The local candidate has exact source and lock authority, reproducible pinned
Dashboard builds, SPDX and license inventories, a zero-finding npm audit,
truthful readiness failure semantics, immutable image rollback, encrypted
backup and full disposable restore, semantic audit durability, corruption and
wrong-key rejection, and clean tracked-source secret gates. Its final commit,
tree, manifest, image, and evidence hashes are generated after the local commit
and reported from ignored evidence.

The supported architecture remains a single-node Dashboard/PostgreSQL topology
with externally owned TLS, identity, secret, backup-custody, scanning, signing,
and production change authorities. Bundled Compose is qualification
infrastructure, not production orchestration.

## Unclosed acceptance gates

- Trusted signing credential unavailable; artifact unsigned and unverified.
- LGPL/MPL/CC-BY and proprietary metadata require distribution/legal review.
- Native Agent installer/update/reboot/rollback lifecycle blocked without a
  disposable Windows host.
- Live beta.3 mixed-version and controlled Agent reconnect blocked without a
  disposable Agent runtime.
- Track B native/elevated 168/168 qualification is blocked without a safe
  disposable Windows host; prior d910af native evidence is not inherited.
- Qualified capacity is limited to 100 synthetic clients on the tested
  single-node topology. The first unstable stage is 250; 500 and 1,000 were not
  attempted by design. The accepted 1,800-second soak completed 42,948 requests
  with zero failures, zero retries, and zero backlog.
- Real external IdP outage and rotation could not be exercised.

`A2D5_P1: PARTIAL`

`A2D5: PARTIAL`

`SOFTWARE_PRODUCTION_CANDIDATE_QUALIFIED: NO`

`SIGNED_PRODUCTION_DISTRIBUTION_READY: NO`

`PRODUCTION_DEPLOYMENT_AUTHORIZED: NO`

`READY_FOR_FINAL_A2D5_CHECKPOINT: NO`

`READY_FOR_IAM-C.1: NO`


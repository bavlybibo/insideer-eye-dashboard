-- INSIDEER EYE Phase 0B.1 — canonical telemetry processing ownership.
-- Routing leases help discovery only. The FORCE-RLS processing ledger owns attempt truth.

alter table telemetry_processing_state
  add column if not exists processing_token text,
  add column if not exists processing_lease_until timestamptz;

create index if not exists telemetry_processing_state_lease_idx
  on telemetry_processing_state (processing_lease_until, updated_at)
  where state = 'processing';

-- Existing pre-0B.1 processing rows intentionally remain reclaimable. Claim logic treats a
-- missing canonical lease/token on a processing row as expired legacy ownership. No broad
-- data rewrite is required during deployment.

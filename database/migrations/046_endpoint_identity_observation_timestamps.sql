-- Keep persisted endpoint identity observations aligned with the repository contract.
alter table endpoint_identity_links
  add column if not exists first_observed_at timestamptz,
  add column if not exists last_observed_at timestamptz;

update endpoint_identity_links
set first_observed_at = coalesce(first_observed_at, created_at),
    last_observed_at = coalesce(last_observed_at, updated_at);

alter table endpoint_identity_links
  alter column first_observed_at set default now(),
  alter column first_observed_at set not null,
  alter column last_observed_at set default now(),
  alter column last_observed_at set not null;

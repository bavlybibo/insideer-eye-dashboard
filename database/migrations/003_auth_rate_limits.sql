create table if not exists login_rate_limits (
  key_hash text primary key,
  failures integer not null default 0 check (failures >= 0),
  first_failure_at timestamptz not null,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists login_rate_limits_cleanup_idx
  on login_rate_limits (updated_at);

comment on table login_rate_limits is
  'Hashed login throttling keys. No raw email address or client IP is persisted.';

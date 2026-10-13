-- 0.63.2 auth/support experience hardening.
-- Keeps public access requests non-credential-issuing while giving administrators
-- a review lifecycle and improving support queue performance.

alter table registration_requests
  add column if not exists department text,
  add column if not exists access_reason text,
  add column if not exists request_count integer not null default 1,
  add column if not exists last_requested_at timestamptz not null default now(),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by text,
  add column if not exists review_notes text;

update registration_requests
set last_requested_at = coalesce(last_requested_at, updated_at, created_at, now()),
    request_count = greatest(coalesce(request_count, 1), 1)
where last_requested_at is null or request_count is null or request_count < 1;

alter table registration_requests
  drop constraint if exists registration_requests_status_check;
alter table registration_requests
  add constraint registration_requests_status_check
  check (status in ('pending', 'reviewed', 'rejected', 'fulfilled'));

alter table registration_requests
  drop constraint if exists registration_requests_request_count_check;
alter table registration_requests
  add constraint registration_requests_request_count_check
  check (request_count >= 1);

create index if not exists registration_requests_status_updated_idx
  on registration_requests (status, updated_at desc);

create index if not exists support_tickets_queue_idx
  on support_tickets (tenant_id, organization_id, environment_id, state, priority, updated_at desc);

comment on table registration_requests is
  'Pre-auth governed access requests. Public submission never creates credentials; administrators review and mark requests fulfilled after external provisioning.';
comment on table login_rate_limits is
  'Hashed pre-auth throttling keys for login and registration request abuse controls. No raw client IP is persisted.';

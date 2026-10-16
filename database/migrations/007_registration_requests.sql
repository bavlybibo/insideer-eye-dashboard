create table if not exists registration_requests (
  id text primary key,
  email text not null,
  full_name text not null,
  organization text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists registration_requests_email_idx
  on registration_requests (lower(email));
create index if not exists registration_requests_status_created_idx
  on registration_requests (status, created_at desc);

alter table iam_authorization_decisions
  add column if not exists authentication_context_summary jsonb not null
  default '{"interactive":false,"method":"unknown"}'::jsonb;

alter table iam_authorization_decisions
  drop constraint if exists iam_authorization_decisions_auth_context_check;
alter table iam_authorization_decisions
  add constraint iam_authorization_decisions_auth_context_check check (
    jsonb_typeof(authentication_context_summary)='object'
    and authentication_context_summary - array['interactive','method','mfa','stepUpPurpose']::text[] = '{}'::jsonb
    and jsonb_typeof(authentication_context_summary->'interactive')='boolean'
    and authentication_context_summary->>'method' in ('oidc','break_glass','local','service','unknown')
    and (
      not authentication_context_summary ? 'mfa'
      or jsonb_typeof(authentication_context_summary->'mfa')='boolean'
    )
    and (
      not authentication_context_summary ? 'stepUpPurpose'
      or authentication_context_summary->>'stepUpPurpose' in ('remote_control','remote_elevation','remote_it_action')
    )
  );

comment on column iam_authorization_decisions.authentication_context_summary is
  'Allowlisted authentication facts only; tokens, claims, credentials, and secrets are prohibited.';

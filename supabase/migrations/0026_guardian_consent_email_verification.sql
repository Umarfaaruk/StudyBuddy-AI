-- ============================================================================
-- 0026: guardian consent confirmed by email
-- ============================================================================
-- Apply BEFORE the matching app code is deployed. Safe with the old code live:
-- the browser never read this table, and the API writes with the service role.
-- ============================================================================

-- The policy lets a student read their own row, which included
-- verification_token: the secret emailed to the guardian. With it a student
-- could have confirmed their own consent. Column grants keep the token, and all
-- writes, server-only.
revoke all on public.guardian_consents from anon, authenticated;
grant select (
  id, user_id, guardian_name, guardian_email, guardian_relationship,
  student_date_of_birth, policy_version, declared_at,
  verification_sent_at, verified_at, withdrawn_at, created_at, updated_at
) on public.guardian_consents to authenticated;

-- Caps how many emails one student account can send to an address they typed.
alter table public.guardian_consents
  add column if not exists verification_send_count integer not null default 0;

-- One token must identify one record.
drop index if exists public.guardian_consents_token_idx;
create unique index guardian_consents_token_idx
  on public.guardian_consents (verification_token);

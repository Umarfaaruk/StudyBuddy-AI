-- ============================================================================
-- Freemium plans: subscriptions, payments, daily AI usage, mock-test limit
-- ============================================================================
-- Free students get a daily AI allowance and one mock test per calendar month
-- (only once private.billing_config.limits_enabled is switched on; see below).
-- Pro (paid through Razorpay) removes both limits until current_period_end.
--
-- WHO WRITES WHAT
--   subscriptions / payments : ONLY the server (api/payments.ts) with the
--                              service-role key, after verifying a Razorpay
--                              signature. Students can read their own rows and
--                              nothing else. There is deliberately no insert or
--                              update policy, so a student cannot grant
--                              themselves Pro from the browser.
--   ai_usage                 : ONLY through consume_ai_request() /
--                              refund_ai_request(), called by api/groq.ts with
--                              the student's own token. SECURITY DEFINER, keyed
--                              on auth.uid(), so a caller can only touch their
--                              own counter.
--   mock_test_attempts       : a BEFORE INSERT trigger refuses a second attempt
--                              in the same month for free students, so the limit
--                              holds even if the UI check is skipped.
--
-- The limits live in private.plan_limits() so changing them is one function,
-- not a hunt through the API and the UI. The client reads them through
-- get_my_plan() rather than hard-coding them.
--
-- Additive and idempotent. Apply AFTER the API code that calls these functions
-- is deployed or before; api/groq.ts fails OPEN if the functions are missing.
-- ============================================================================

create schema if not exists private;

-- ── Limits ─────────────────────────────────────────────────────────────────
create or replace function private.plan_limits()
returns table (free_ai_per_day integer, free_mocks_per_month integer)
language sql immutable
as $$ select 20, 1 $$;

-- ── Master switch ──────────────────────────────────────────────────────────
-- Limits ship OFF. Enforcing a paywall before students can actually pay
-- (Razorpay keys not yet in Vercel) would just lock them out. Usage is still
-- counted while off. Turn on once a test payment has gone through:
--   update private.billing_config set limits_enabled = true;
create table if not exists private.billing_config (
  id             boolean primary key default true check (id),
  limits_enabled boolean not null default false
);
insert into private.billing_config (id) values (true) on conflict (id) do nothing;

create or replace function private.limits_enabled()
returns boolean
language sql stable security definer
set search_path = ''
as $$ select coalesce((select c.limits_enabled from private.billing_config c where c.id), false) $$;

-- ── Subscriptions (one row per student) ────────────────────────────────────
create table if not exists public.subscriptions (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  plan               text not null default 'free' check (plan in ('free', 'pro')),
  -- Pro is a prepaid pass, not an auto-renewing mandate: each payment extends
  -- current_period_end. Expired Pro reads as free with no job needed.
  current_period_end timestamptz,
  last_payment_id    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "subscriptions_own_read" on public.subscriptions;
create policy "subscriptions_own_read" on public.subscriptions for select
  using (user_id = (select auth.uid()));

drop policy if exists "subscriptions_admin_read" on public.subscriptions;
create policy "subscriptions_admin_read" on public.subscriptions for select
  using (private.is_admin((select auth.uid())));

-- ── Payments ledger (one row per Razorpay order) ───────────────────────────
create table if not exists public.payments (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  plan_code            text not null check (plan_code in ('pro_monthly', 'pro_yearly')),
  amount_paise         integer not null check (amount_paise > 0),
  currency             text not null default 'INR',
  status               text not null default 'created'
                         check (status in ('created', 'paid', 'failed')),
  -- Days of Pro this payment buys. Stored so a later price change cannot
  -- alter what an already-paid order grants.
  period_days          integer not null check (period_days > 0),
  paid_at              timestamptz,
  created_at           timestamptz not null default now()
);

create index if not exists payments_user_idx on public.payments (user_id, created_at desc);

alter table public.payments enable row level security;

drop policy if exists "payments_own_read" on public.payments;
create policy "payments_own_read" on public.payments for select
  using (user_id = (select auth.uid()));

drop policy if exists "payments_admin_read" on public.payments;
create policy "payments_admin_read" on public.payments for select
  using (private.is_admin((select auth.uid())));

-- ── Daily AI usage ─────────────────────────────────────────────────────────
create table if not exists public.ai_usage (
  user_id    uuid not null references auth.users(id) on delete cascade,
  -- India-time day, so the allowance resets at midnight for the students
  -- using it rather than at 05:30 IST.
  usage_date date not null,
  count      integer not null default 0 check (count >= 0),
  primary key (user_id, usage_date)
);

alter table public.ai_usage enable row level security;

drop policy if exists "ai_usage_own_read" on public.ai_usage;
create policy "ai_usage_own_read" on public.ai_usage for select
  using (user_id = (select auth.uid()));

-- ── Helpers ────────────────────────────────────────────────────────────────
create or replace function private.is_pro(p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user
      and s.plan = 'pro'
      and s.current_period_end > now()
  );
$$;

create or replace function private.ist_today()
returns date
language sql stable
as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- Atomically check and spend one AI request. Returns whether it was allowed
-- and what is left (null remaining = unlimited).
create or replace function public.consume_ai_request()
returns table (allowed boolean, used integer, daily_limit integer, is_pro boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_limit integer;
  v_pro   boolean;
  v_used  integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  v_pro := private.is_pro(v_uid);
  select l.free_ai_per_day into v_limit from private.plan_limits() l;

  if v_pro or not private.limits_enabled() then
    -- Still counted (useful for abuse monitoring), never refused.
    insert into public.ai_usage as u (user_id, usage_date, count)
    values (v_uid, private.ist_today(), 1)
    on conflict (user_id, usage_date) do update set count = u.count + 1
    returning u.count into v_used;
    return query select true, v_used, null::integer, v_pro;
    return;
  end if;

  -- Only increments while under the limit; the WHERE makes check+spend one
  -- statement, so two parallel requests cannot both take the last slot.
  insert into public.ai_usage as u (user_id, usage_date, count)
  values (v_uid, private.ist_today(), 1)
  on conflict (user_id, usage_date) do update set count = u.count + 1
    where u.count < v_limit
  returning u.count into v_used;

  if v_used is null then
    select u.count into v_used from public.ai_usage u
    where u.user_id = v_uid and u.usage_date = private.ist_today();
    return query select false, coalesce(v_used, v_limit), v_limit, false;
  else
    return query select true, v_used, v_limit, false;
  end if;
end;
$$;

-- Give a request back when the upstream AI call failed, so a Groq outage does
-- not eat a student's allowance.
create or replace function public.refund_ai_request()
returns void
language sql security definer
set search_path = ''
as $$
  update public.ai_usage
     set count = greatest(count - 1, 0)
   where user_id = auth.uid() and usage_date = private.ist_today();
$$;

-- Everything the UI needs to draw plan badges and remaining counts.
create or replace function public.get_my_plan()
returns table (
  plan text, current_period_end timestamptz,
  ai_used_today integer, ai_daily_limit integer,
  mocks_used_this_month integer, mocks_monthly_limit integer
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_pro boolean;
  v_ai_limit integer;
  v_mock_limit integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  v_pro := private.is_pro(v_uid);
  select l.free_ai_per_day, l.free_mocks_per_month into v_ai_limit, v_mock_limit
  from private.plan_limits() l;
  if not private.limits_enabled() then
    v_ai_limit := null;
    v_mock_limit := null;
  end if;

  return query
  select
    case when v_pro then 'pro' else 'free' end,
    (select s.current_period_end from public.subscriptions s where s.user_id = v_uid),
    coalesce((select u.count from public.ai_usage u
              where u.user_id = v_uid and u.usage_date = private.ist_today()), 0),
    case when v_pro then null else v_ai_limit end,
    (select count(*)::integer from public.mock_test_attempts a
      where a.user_id = v_uid
        and a.started_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    case when v_pro then null else v_mock_limit end;
end;
$$;

-- ── Mock-test limit, enforced in the database ──────────────────────────────
create or replace function private.enforce_mock_limit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_used  integer;
begin
  if not private.limits_enabled() or private.is_pro(new.user_id) or private.is_admin(new.user_id) then
    return new;
  end if;
  select l.free_mocks_per_month into v_limit from private.plan_limits() l;
  select count(*) into v_used from public.mock_test_attempts a
   where a.user_id = new.user_id
     and a.started_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  if v_used >= v_limit then
    -- The client matches on this exact message to open the upgrade modal.
    raise exception 'mock_limit_reached' using errcode = 'P0001',
      hint = 'Free plan includes ' || v_limit || ' mock test per month. Upgrade to Pro for unlimited mocks.';
  end if;
  return new;
end;
$$;

drop trigger if exists mock_attempts_enforce_limit on public.mock_test_attempts;
create trigger mock_attempts_enforce_limit
  before insert on public.mock_test_attempts
  for each row execute function private.enforce_mock_limit();

-- ── Grants ─────────────────────────────────────────────────────────────────
revoke all on function public.consume_ai_request() from public, anon;
revoke all on function public.refund_ai_request()  from public, anon;
revoke all on function public.get_my_plan()        from public, anon;
grant execute on function public.consume_ai_request() to authenticated;
grant execute on function public.refund_ai_request()  to authenticated;
grant execute on function public.get_my_plan()        to authenticated;

revoke all on function private.is_pro(uuid)        from public, anon, authenticated;
revoke all on function private.limits_enabled()    from public, anon, authenticated;
revoke all on private.billing_config               from public, anon, authenticated;
revoke all on function private.enforce_mock_limit() from public, anon, authenticated;

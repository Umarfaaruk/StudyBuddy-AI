-- ============================================================================
-- 0022 — XP pays for learning, not idle time; streak freeze
-- ============================================================================
-- Goes with src/lib/xpRules.ts. NOT applied to production yet: apply only
-- with the owner's go-ahead. The app works without it (client caps the
-- study-time XP and simply leaves streak freezes off until the column exists).
--
-- 1. user_streaks.last_freeze_date
--    The day a streak freeze last covered a missed day. A freeze refills
--    7 days after use. Null = a freeze is ready.
--
-- 2. add_xp(): daily cap on study-time XP
--    Study time now earns 1 XP a minute, at most 60 XP a day (India time).
--    The client already respects that, but add_xp is callable by any signed-in
--    user, so the cap must also live here or a direct RPC call skips it.
--    Over-cap study_session awards are trimmed to what is left (or dropped),
--    never rejected, so an old client in someone's open tab keeps working.
--    Everything else (bounds, sources incl. 'referral', grants) is unchanged
--    from 0008.

alter table public.user_streaks
  add column if not exists last_freeze_date date;

create or replace function public.add_xp(p_amount integer, p_source text)
returns void language plpgsql security definer
set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_today timestamptz;
  v_used  integer;
  v_cap   constant integer := 60;  -- keep in sync with STUDY_XP_DAILY_CAP
begin
  if v_uid is null then
    raise exception 'add_xp requires an authenticated user';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > 2000 then
    raise exception 'add_xp: p_amount must be between 1 and 2000 (got %)', p_amount;
  end if;

  if p_source is null or p_source not in
     ('study_session', 'quiz', 'lesson', 'diagnostic', 'review', 'practice', 'mock', 'referral') then
    raise exception 'add_xp: unrecognised p_source %', p_source;
  end if;

  if p_source = 'study_session' then
    -- Midnight today in India, as a timestamptz.
    v_today := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
    select coalesce(sum(xp_amount), 0) into v_used
      from public.xp_logs
     where user_id = v_uid
       and source_type = 'study_session'
       and created_at >= v_today;
    p_amount := least(p_amount, greatest(v_cap - v_used, 0));
    if p_amount <= 0 then
      return;
    end if;
  end if;

  insert into public.xp_logs (user_id, xp_amount, source_type)
  values (v_uid, p_amount, p_source)
  on conflict do nothing;

  update public.profiles
     set total_xp = total_xp + p_amount, updated_at = now()
   where id = v_uid;
end $$;

revoke execute on function public.add_xp(integer, text) from public;
grant  execute on function public.add_xp(integer, text) to authenticated, service_role;

-- ============================================================================
-- 0025: students cannot edit their own XP; the leaderboard shows everyone
-- ============================================================================
-- Safe to apply BEFORE the matching app code is deployed, and it should be:
-- the new Leaderboard page calls get_leaderboard(), which this file creates.
-- The app already running keeps working (its total_xp write is ignored, and
-- it does not look at what add_xp() returns).
--
-- What this does NOT do: AI quizzes and lessons are marked in the browser, so
-- the database cannot prove one was really done. A student calling add_xp() by
-- hand can still claim up to the daily limits below, and no more.
-- ============================================================================


-- ── 1. xp_logs is written only by add_xp() ─────────────────────────────────
-- own_insert / own_update let a student write any amount straight into the
-- table every XP total is summed from. Students keep read access to their own
-- rows (own_select); admins keep admin_all.
drop policy if exists "own_insert" on public.xp_logs;
drop policy if exists "own_update" on public.xp_logs;
drop policy if exists "own_delete" on public.xp_logs;


-- ── 2. profiles.total_xp is written only by add_xp() ───────────────────────
-- Same function as 0023 with total_xp added. Kept quietly rather than refused:
-- app versions before this one write total_xp back from the dashboard.
-- add_xp() is SECURITY DEFINER, so current_user is its owner there and the
-- early return lets it through.
create or replace function private.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon')
     or private.is_admin((select auth.uid())) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role      := 'student';
    new.is_active := true;
    new.total_xp  := 0;
    return new;
  end if;

  if new.role is distinct from old.role
     or new.is_active is distinct from old.is_active then
    raise exception 'role and is_active can only be changed by an admin'
      using errcode = '42501';
  end if;

  new.total_xp      := old.total_xp;
  new.email         := coalesce(old.email, new.email);
  new.referral_code := coalesce(old.referral_code, new.referral_code);
  return new;
end;
$$;


-- ── 3. add_xp(): limits per award and per day, for every source ────────────
-- Before, only study time had a daily limit: add_xp(2000, 'quiz') in a loop
-- gave unlimited XP. Amounts over a limit are trimmed, never rejected.
-- Keep the numbers in sync with XP_LIMITS in src/lib/xpRules.ts.
--
-- Returns the XP actually added, so the app can show the true number. The
-- return type changes from void, which needs a drop.
--
-- diagnostic, review, practice and referral are no longer accepted: nothing in
-- the app awards them, so they were only a way in.
drop function if exists public.add_xp(integer, text);

create function public.add_xp(p_amount integer, p_source text)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_per_award integer;
  v_per_day   integer;
  v_today     timestamptz;
  v_used      integer;
begin
  if v_uid is null then
    raise exception 'add_xp requires an authenticated user';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'add_xp: p_amount must be positive (got %)', p_amount;
  end if;

  case p_source
    when 'study_session' then v_per_award := 60;  v_per_day := 60;
    when 'quiz'          then v_per_award := 100; v_per_day := 300;
    when 'lesson'        then v_per_award := 20;  v_per_day := 100;
    when 'mock'          then v_per_award := 400; v_per_day := 400;
    else raise exception 'add_xp: unrecognised p_source %', p_source;
  end case;

  -- One award at a time per student, so parallel calls cannot each see the
  -- same unused allowance.
  perform 1 from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'add_xp: no profile for this user';
  end if;

  -- Midnight today in India, as a timestamptz.
  v_today := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  select coalesce(sum(xp_amount), 0) into v_used
    from public.xp_logs
   where user_id = v_uid and source_type = p_source and created_at >= v_today;

  p_amount := least(p_amount, v_per_award, greatest(v_per_day - v_used, 0));
  if p_amount <= 0 then
    return 0;
  end if;

  -- clock_timestamp(): the row is dated after the lock was taken, not when a
  -- waiting call began.
  insert into public.xp_logs (user_id, xp_amount, source_type, created_at)
  values (v_uid, p_amount, p_source, clock_timestamp());

  update public.profiles
     set total_xp = coalesce(total_xp, 0) + p_amount, updated_at = now()
   where id = v_uid;

  return p_amount;
end $$;

revoke all on function public.add_xp(integer, text) from public, anon;
grant execute on function public.add_xp(integer, text) to authenticated, service_role;


-- ── 4. The leaderboard ─────────────────────────────────────────────────────
-- xp_logs is private to each student, so the page could only ever total the
-- viewer's own rows. This returns the ranked result and nothing else: no
-- email, date of birth, age or place. Students who are not the viewer's
-- friends appear as first name and last initial ("Ravi K.").
--
-- Top 20, plus the viewer's own row when they rank lower. participants is
-- everyone with XP in the window. Days and weeks start at midnight in India;
-- the week starts on Monday.
create or replace function public.get_leaderboard(p_window text, p_friends_only boolean default false)
returns table (place integer, id uuid, display_name text, xp integer, is_you boolean, participants integer)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_local timestamp := now() at time zone 'Asia/Kolkata';
  v_since timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  case p_window
    when 'today' then v_since := date_trunc('day',  v_local) at time zone 'Asia/Kolkata';
    when 'week'  then v_since := date_trunc('week', v_local) at time zone 'Asia/Kolkata';
    when 'all'   then v_since := '-infinity';
    else raise exception 'get_leaderboard: unknown window %', p_window;
  end case;

  return query
  with friends as (
    select case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as fid
      from public.friendships f
     where f.status = 'accepted' and v_uid in (f.requester_id, f.addressee_id)
  ),
  totals as (
    select l.user_id, sum(l.xp_amount)::integer as total, max(l.created_at) as reached_at
      from public.xp_logs l
     where l.created_at >= v_since
     group by l.user_id
    having sum(l.xp_amount) > 0
  ),
  ranked as (
    select p.id as pid,
           t.total,
           regexp_split_to_array(coalesce(nullif(trim(p.full_name), ''), 'Student'), '\s+') as parts,
           (p.id = v_uid or p.id in (select fid from friends)) as known,
           -- A tie goes to whoever got there first.
           row_number() over (order by t.total desc, t.reached_at, p.id)::integer as rn,
           count(*) over ()::integer as n
      from totals t
      join public.profiles p on p.id = t.user_id
     where p.is_active is not false
       and (not coalesce(p_friends_only, false)
            or p.id = v_uid or p.id in (select fid from friends))
  )
  select r.rn,
         r.pid,
         case when r.known or cardinality(r.parts) = 1 then array_to_string(r.parts, ' ')
              else r.parts[1] || ' ' || upper(left(r.parts[cardinality(r.parts)], 1)) || '.'
         end,
         r.total,
         r.pid = v_uid,
         r.n
    from ranked r
   where r.rn <= 20 or r.pid = v_uid
   order by r.rn;
end $$;

revoke all on function public.get_leaderboard(text, boolean) from public, anon;
grant execute on function public.get_leaderboard(text, boolean) to authenticated;

-- ============================================================================
-- 0027 — streaks kept by the database, percentile that sees other students
--
-- ORDER: deploy the app code that calls record_study_day() FIRST, then run
-- this. The app falls back to the old direct write while the function is
-- missing. The other way round, an old build could no longer save streaks.
--
-- 1. user_streaks was writable by its owner, so a student could type in any
--    streak. It is now read-only for students and record_study_day() is the
--    only way to extend it: once a day, India time, same rules as nextStreak()
--    in src/lib/xpRules.ts.
-- 2. get_student_cards() showed the stored streak, which goes stale after a
--    break. It now returns 0 for a streak that has lapsed.
-- 3. mock_test_percentile() ran with the caller's rights, so RLS hid everyone
--    else's attempts and the percentile only compared a student with
--    themselves. It now counts all attempts, returns one number only, and
--    never for fewer than 5 attempts.
--
-- Safe to run twice.
-- ============================================================================

-- ── 1. Streaks ─────────────────────────────────────────────────────────────

create or replace function public.record_study_day()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_today  date := (now() at time zone 'Asia/Kolkata')::date;
  v_row    public.user_streaks%rowtype;
  v_gap    integer;
  v_next   integer;
  v_frozen date;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  insert into public.user_streaks (user_id, current_streak, longest_streak)
  values (v_uid, 0, 0)
  on conflict (user_id) do nothing;

  -- Locked, so two tabs saving together cannot both add a day.
  select * into v_row from public.user_streaks where user_id = v_uid for update;

  v_gap    := v_today - v_row.last_study_date;
  v_next   := greatest(coalesce(v_row.current_streak, 0), 0);
  v_frozen := v_row.last_freeze_date;

  if v_gap is null then
    v_next := 1;
  elsif v_gap <= 0 then
    v_next := greatest(v_next, 1);
  elsif v_gap = 1 then
    v_next := v_next + 1;
  elsif v_gap = 2 and v_next > 0
        and (v_frozen is null or v_today - v_frozen >= 7) then
    v_next   := v_next + 1;
    v_frozen := v_today - 1;
  else
    v_next := 1;
  end if;

  update public.user_streaks
     set current_streak   = v_next,
         longest_streak   = greatest(coalesce(longest_streak, 0), v_next),
         last_study_date  = greatest(coalesce(last_study_date, v_today), v_today),
         last_freeze_date = v_frozen,
         updated_at       = now()
   where user_id = v_uid;

  return json_build_object(
    'current_streak', v_next,
    'longest_streak', greatest(coalesce(v_row.longest_streak, 0), v_next),
    'freeze_used',    v_frozen is distinct from v_row.last_freeze_date
  );
end $$;

revoke all on function public.record_study_day() from public, anon;
grant execute on function public.record_study_day() to authenticated;

drop policy if exists own_insert on public.user_streaks;
drop policy if exists own_update on public.user_streaks;
drop policy if exists own_delete on public.user_streaks;
revoke insert, update, delete, truncate on public.user_streaks from anon, authenticated;

-- ── 2. Student cards ───────────────────────────────────────────────────────

create or replace function public.get_student_cards(p_ids uuid[])
returns table (id uuid, full_name text, avatar_url text, total_xp integer, current_streak integer)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select p.id, p.full_name, p.avatar_url, p.total_xp::integer,
         case
           when t.d - s.last_study_date <= 1 then coalesce(s.current_streak, 0)
           when t.d - s.last_study_date = 2
                and (s.last_freeze_date is null or t.d - s.last_freeze_date >= 7)
             then coalesce(s.current_streak, 0)
           else 0
         end::integer
    from public.profiles p
    cross join today t
    left join public.user_streaks s on s.user_id = p.id
   where (select auth.uid()) is not null
     and p.id = any (p_ids)
   limit 200;
$$;

revoke all on function public.get_student_cards(uuid[]) from public, anon;
grant execute on function public.get_student_cards(uuid[]) to authenticated;

-- ── 3. Mock test percentile ────────────────────────────────────────────────

create or replace function public.mock_test_percentile(
  p_mock_test_id uuid,
  p_score        numeric,
  p_min_sample   integer default 5
)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then null
    -- The caller may ask for a bigger sample, never a smaller one: with one or
    -- two attempts a percentile would give away another student's score.
    when count(*) < greatest(coalesce(p_min_sample, 5), 5) then null
    else round(100.0 * count(*) filter (where a.score < p_score) / nullif(count(*), 0), 2)
  end
  from public.mock_test_attempts a
  where a.mock_test_id = p_mock_test_id
    and a.status = 'completed'
    and a.score is not null;
$$;

revoke all on function public.mock_test_percentile(uuid, numeric, integer) from public, anon;
grant execute on function public.mock_test_percentile(uuid, numeric, integer) to authenticated;

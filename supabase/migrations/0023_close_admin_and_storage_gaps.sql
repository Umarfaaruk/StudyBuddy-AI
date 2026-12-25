-- ============================================================================
-- 0023: stop self-promotion to admin, scope storage, add abuse limits
-- ============================================================================
-- Safe to apply BEFORE the matching app code is deployed: everything here is
-- either additive or only blocks writes the app never makes. The one change
-- that needs the new code live first is in 0024.
-- ============================================================================


-- ── 1. Students must not be able to edit privileged profile columns ────────
--
-- profiles_self_rw lets a student update their own row, and RLS works on rows,
-- not columns. private.is_admin() reads profiles.role, so
--     update profiles set role = 'admin' where id = <me>
-- from the browser console made any student a full admin.
--
-- A trigger rather than column grants, because the app reads its own row with
-- select("*") and column-level grants would break that.
--
-- SECURITY INVOKER on purpose: current_user is then the role that issued the
-- write. The browser is always `authenticated` or `anon`; the API's service
-- role, the SQL editor, and SECURITY DEFINER functions such as
-- handle_new_user() run as something else and are left alone.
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
    return new;
  end if;

  if new.role is distinct from old.role
     or new.is_active is distinct from old.is_active then
    raise exception 'role and is_active can only be changed by an admin'
      using errcode = '42501';
  end if;

  -- Sign-in address: changing it here would redirect the weekly email to an
  -- unverified inbox. Kept quietly rather than refused, because the classic
  -- onboarding upsert sends the column on every save.
  new.email         := coalesce(old.email, new.email);
  new.referral_code := coalesce(old.referral_code, new.referral_code);
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_columns on public.profiles;
create trigger trg_protect_profile_columns
  before insert or update on public.profiles
  for each row execute function private.protect_profile_columns();


-- ── 2. A friend request must be accepted by the person who received it ─────
-- Previously the sender could insert an already-accepted row, or accept their
-- own request.
drop policy if exists "friend_insert" on public.friendships;
create policy "friend_insert" on public.friendships for insert
  with check ((select auth.uid()) = requester_id and status = 'pending');

drop policy if exists "friend_update" on public.friendships;
create policy "friend_update" on public.friendships for update
  using ((select auth.uid()) = addressee_id)
  with check ((select auth.uid()) = addressee_id);


-- ── 3. Storage: policies, size and type limits, private screenshots ────────
-- The Mumbai project was created without any storage.objects policy, so every
-- avatar and issue-screenshot upload was refused.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true), ('complaints', 'complaints', false)
on conflict (id) do nothing;

update storage.buckets
   set file_size_limit = 2097152,                       -- 2 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'avatars';

-- Screenshots can show a student's personal details. Private bucket; the app
-- reads them through short-lived signed URLs.
update storage.buckets
   set public = false,
       file_size_limit = 5242880,                       -- 5 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'complaints';

drop policy if exists "avatar_read"        on storage.objects;
drop policy if exists "avatar_read_own"    on storage.objects;
drop policy if exists "avatar_write"       on storage.objects;
drop policy if exists "avatar_update"      on storage.objects;
drop policy if exists "avatar_delete"      on storage.objects;
drop policy if exists "complaint_read"     on storage.objects;
drop policy if exists "complaint_write"    on storage.objects;

-- Own folder only: enough for upload(..., { upsert: true }), without letting
-- anyone list every student's files. Public avatar URLs do not need a policy.
create policy "avatar_read_own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar_update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "complaint_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'complaints'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
         or private.is_admin((select auth.uid())))
  );
create policy "complaint_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'complaints' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- ── 4. Looking up other students without exposing their whole profile ──────
-- These return a name, a picture and study stats. Never email, date of birth,
-- age or location. 0024 then removes direct access to other students' rows.
create or replace function public.search_students(p_term text)
returns table (id uuid, full_name text, avatar_url text)
language sql stable security definer
set search_path = ''
as $$
  -- Name: partial match, with LIKE wildcards in the input taken literally.
  -- Email: exact match only, so an address can be used to find a friend you
  -- already know but not to discover addresses.
  select p.id, p.full_name, p.avatar_url
    from public.profiles p
   where (select auth.uid()) is not null
     and p.id <> (select auth.uid())
     and length(trim(p_term)) between 2 and 100
     and (p.full_name ilike '%' || replace(replace(replace(trim(p_term), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or lower(p.email) = lower(trim(p_term)))
   order by p.full_name
   limit 10;
$$;

create or replace function public.get_student_cards(p_ids uuid[])
returns table (id uuid, full_name text, avatar_url text, total_xp integer, current_streak integer)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.avatar_url, p.total_xp::integer, coalesce(s.current_streak, 0)::integer
    from public.profiles p
    left join public.user_streaks s on s.user_id = p.id
   where (select auth.uid()) is not null
     and p.id = any (p_ids)
   limit 200;
$$;

create or replace function public.find_referrer(p_code text)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select p.id from public.profiles p
   where (select auth.uid()) is not null and p.referral_code = p_code
   limit 1;
$$;


-- ── 5. Abuse limits for the paid AI and lookup endpoints ───────────────────
-- Separate from the free/Pro allowance in 0021, which is a business rule.
-- This caps what one signed-in account can do in a minute and in a day, so a
-- script with a valid login cannot burn the Groq or YouTube quota.
create table if not exists private.rate_limits (
  user_id      uuid not null references auth.users(id) on delete cascade,
  bucket       text not null,
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (user_id, bucket, window_start)
);
alter table private.rate_limits enable row level security;
revoke all on private.rate_limits from public, anon, authenticated;

create or replace function public.check_rate_limit(p_bucket text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_per_min integer;
  v_per_day integer;
  v_minute  integer;
  v_day     integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  case p_bucket
    when 'ai'      then v_per_min := 20; v_per_day := 400;
    when 'youtube' then v_per_min := 6;  v_per_day := 60;
    when 'library' then v_per_min := 30; v_per_day := 600;
    else raise exception 'unknown rate limit bucket';
  end case;

  -- ':m' and ':d' keep the two windows apart at midnight, when both truncate
  -- to the same instant.
  insert into private.rate_limits as r (user_id, bucket, window_start, hits)
  values (v_uid, p_bucket || ':m', date_trunc('minute', now()), 1)
  on conflict (user_id, bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_minute;

  -- Over the minute limit: do not also spend the daily budget.
  if v_minute > v_per_min then
    return false;
  end if;

  insert into private.rate_limits as r (user_id, bucket, window_start, hits)
  values (v_uid, p_bucket || ':d', date_trunc('day', now()), 1)
  on conflict (user_id, bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_day;

  -- First hit of a new minute: drop this student's expired counters.
  if v_minute = 1 then
    delete from private.rate_limits r
     where r.user_id = v_uid
       and ((r.bucket like '%:m' and r.window_start < now() - interval '5 minutes')
         or (r.bucket like '%:d' and r.window_start < now() - interval '2 days'));
  end if;

  return v_day <= v_per_day;
end;
$$;


-- ── 6. Grants ──────────────────────────────────────────────────────────────
revoke all on function public.search_students(text)     from public, anon;
revoke all on function public.get_student_cards(uuid[]) from public, anon;
revoke all on function public.find_referrer(text)       from public, anon;
revoke all on function public.check_rate_limit(text)    from public, anon;
grant execute on function public.search_students(text)     to authenticated;
grant execute on function public.get_student_cards(uuid[]) to authenticated;
grant execute on function public.find_referrer(text)       to authenticated;
grant execute on function public.check_rate_limit(text)    to authenticated;

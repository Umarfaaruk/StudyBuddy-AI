-- ============================================================================
-- 0028: accepting a friend request may change only its status
-- ============================================================================
-- Safe to apply before or after the app code: the app only ever sets status.
--
-- friend_update (0023) checks that the caller is the addressee, but not that
-- the other columns stay the same. Someone with two accounts could send
-- themselves a request, then set requester_id to any student's id and status
-- to 'accepted', and so appear as that student's friend without asking: full
-- name on the leaderboard, and a place in their friends list.
--
-- Column privileges rather than a trigger: RLS still decides which rows.
--
-- Rollback:
--   grant update on public.friendships to authenticated;
-- ============================================================================
revoke update on public.friendships from anon, authenticated;
grant update (status) on public.friendships to authenticated;

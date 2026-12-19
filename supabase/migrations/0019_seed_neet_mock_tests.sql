-- ============================================================================
-- Mock tests for NEET
-- ============================================================================
-- 0018 gave NEET a 40-question bank, but no mock_tests rows offered those
-- questions as a timed paper, so /mock (and the Exam Prep hub's mock step)
-- still showed a NEET student an empty list while every other track had two.
--
-- Same shape as 0011 (GATE). question_count stays <= the 40 published NEET
-- questions so a test is never silently built short and scored out of more
-- than it served. Idempotent: re-running inserts nothing new.
--
-- Apply AFTER 0018 — without the questions these papers have nothing to draw.
-- ============================================================================

insert into public.mock_tests (exam_track_id, title, scope, question_count, duration_minutes, is_active)
select v.track, v.title, 'full_syllabus', v.qcount, v.mins, true
from (values
  ('neet', 'NEET - Full Length Mock 1', 30, 45),
  ('neet', 'NEET - Quick Sprint',       15, 20)
) as v(track, title, qcount, mins)
where not exists (
  select 1 from public.mock_tests m
   where m.exam_track_id = v.track and m.title = v.title
);

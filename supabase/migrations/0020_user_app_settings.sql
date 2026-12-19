-- ============================================================================
-- Per-user app settings (AI tutor style, notification choices)
-- ============================================================================
-- Settings → "AI Tutor Preferences" and "Notification Preferences" were
-- toggles that saved nowhere: they reset on reload and nothing read them.
-- They now live in one jsonb column on the student's own user_preferences row,
-- which RLS already restricts to its owner.
--
-- Shape (all keys optional; the client fills defaults):
--   { "tutorTone": "academic" | "friendly" | "direct",
--     "socratic": boolean,
--     "notifications": { "weeklyEmail": boolean, "streakReminder": boolean } }
--
-- api/send-weekly-emails.ts skips anyone with notifications.weeklyEmail=false.
-- Additive and idempotent.
-- ============================================================================

alter table public.user_preferences
  add column if not exists app_settings jsonb not null default '{}'::jsonb;

comment on column public.user_preferences.app_settings is
'Student-editable app settings (tutor tone, Socratic mode, notification opt-ins). Written from Settings; read by the AI tutor prompts and the weekly email job.';

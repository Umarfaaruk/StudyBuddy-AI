/**
 * XP rules: XP pays for learning, not for leaving a timer running.
 *
 * Pure functions only (no Supabase), so they can be unit tested
 * (tests/unit/xpRules.test.mjs) and the numbers live in one place.
 *
 *   • Study time  — 1 XP a minute, at most 60 XP a day from time alone.
 *                   (Was 5 XP a minute with no cap: an idle tab out-earned
 *                   a student who aced three quizzes.)
 *   • Quiz        — 10 XP per correct answer. A retake of the same quiz only
 *                   pays for answers beyond your previous best, so replaying
 *                   an easy quiz is not a farm.
 *                   +20 the first time you reach 80% on it.
 *                   +30 when a weak chapter (average under 60%) jumps 10+ points.
 *   • Mock test   — 2 XP per correct answer (max 150), +50 for your first
 *                   mock, then +5 XP for every point you beat your best by.
 *
 * Server side, add_xp() (migration 0025) trims every award to XP_LIMITS, so
 * calling the RPC directly cannot get round them.
 */

export const STUDY_XP_PER_MINUTE = 1;
export const STUDY_XP_DAILY_CAP = 60;

export const QUIZ_XP_PER_CORRECT = 10;
export const QUIZ_MASTERY_PCT = 80;
export const QUIZ_MASTERY_BONUS = 20;

export const WEAK_CHAPTER_PCT = 60;
export const WEAK_CHAPTER_MIN_GAIN = 10;
export const WEAK_CHAPTER_BONUS = 30;

export const MOCK_XP_PER_CORRECT = 2;
export const MOCK_CORRECT_XP_CAP = 150;
export const MOCK_FIRST_BONUS = 50;
export const MOCK_XP_PER_POINT_GAINED = 5;
export const MOCK_GAIN_XP_CAP = 250;

/**
 * What add_xp() allows for each source, per award and per day (India time).
 * Keep in sync with migration 0025. A rule above must never pay more than its
 * perAward, or the student is shown XP the database then trims.
 */
export const XP_LIMITS = {
  study_session: { perAward: 60, perDay: STUDY_XP_DAILY_CAP },
  quiz: { perAward: 100, perDay: 300 },
  lesson: { perAward: 20, perDay: 100 },
  mock: { perAward: 400, perDay: 400 },
} as const;

export type XpSource = keyof typeof XP_LIMITS;

export interface XpLine {
  label: string;
  xp: number;
}

export interface XpAward {
  total: number;
  lines: XpLine[];
}

const clampInt = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, Math.floor(Number.isFinite(n) ? n : 0)));

function award(lines: XpLine[], max: number): XpAward {
  const kept = lines.filter((l) => l.xp > 0);
  const total = Math.min(max, kept.reduce((s, l) => s + l.xp, 0));
  return { total, lines: kept };
}

/**
 * XP for a study-timer session. `earnedToday` is the study-time XP already
 * logged today; the session only fills what is left under the daily cap.
 */
export function studySessionXp(durationSeconds: number, earnedToday = 0): number {
  const minutes = clampInt(durationSeconds / 60, 0, 24 * 60);
  const left = clampInt(STUDY_XP_DAILY_CAP - earnedToday, 0, STUDY_XP_DAILY_CAP);
  return Math.min(minutes * STUDY_XP_PER_MINUTE, left);
}

export interface QuizXpInput {
  correct: number;
  total: number;
  /** Best correct count on an earlier attempt at the SAME quiz, or null if this is the first. */
  prevBestCorrect: number | null;
  /** Best percentage on an earlier attempt at the same quiz, or null. */
  prevBestPct: number | null;
  /** The topic's average quiz score before this attempt, or null if never quizzed. */
  prevTopicAvgPct: number | null;
}

export function quizXp(input: QuizXpInput): XpAward {
  const total = Math.max(0, Math.floor(input.total));
  const correct = clampInt(input.correct, 0, total);
  if (total === 0) return { total: 0, lines: [] };
  const pct = (correct / total) * 100;

  const lines: XpLine[] = [];
  if (input.prevBestCorrect == null) {
    lines.push({ label: `${correct} correct answer${correct === 1 ? "" : "s"}`, xp: correct * QUIZ_XP_PER_CORRECT });
  } else {
    const gained = Math.max(0, correct - input.prevBestCorrect);
    lines.push({ label: `${gained} more correct than your best`, xp: gained * QUIZ_XP_PER_CORRECT });
  }

  if (pct >= QUIZ_MASTERY_PCT && (input.prevBestPct == null || input.prevBestPct < QUIZ_MASTERY_PCT)) {
    lines.push({ label: `First time at ${QUIZ_MASTERY_PCT}%+`, xp: QUIZ_MASTERY_BONUS });
  }

  const prevAvg = input.prevTopicAvgPct;
  if (prevAvg != null && prevAvg < WEAK_CHAPTER_PCT && pct >= prevAvg + WEAK_CHAPTER_MIN_GAIN) {
    lines.push({ label: "Weak chapter improving", xp: WEAK_CHAPTER_BONUS });
  }

  return award(lines, XP_LIMITS.quiz.perAward);
}

export interface MockXpInput {
  correct: number;
  /** Score as a percentage, 0–100. */
  scorePct: number;
  /** Best percentage across the student's earlier completed mocks, or null if this is the first. */
  prevBestPct: number | null;
}

export function mockXp(input: MockXpInput): XpAward {
  const correct = Math.max(0, Math.floor(input.correct));
  const lines: XpLine[] = [
    { label: `${correct} correct answer${correct === 1 ? "" : "s"}`, xp: Math.min(MOCK_CORRECT_XP_CAP, correct * MOCK_XP_PER_CORRECT) },
  ];
  if (input.prevBestPct == null) {
    lines.push({ label: "First mock test", xp: MOCK_FIRST_BONUS });
  } else if (input.scorePct > input.prevBestPct) {
    const points = input.scorePct - input.prevBestPct;
    lines.push({
      label: `Beat your best by ${Math.round(points * 10) / 10} points`,
      xp: Math.min(MOCK_GAIN_XP_CAP, Math.round(points * MOCK_XP_PER_POINT_GAINED)),
    });
  }
  return award(lines, XP_LIMITS.mock.perAward);
}

/**
 * The award as the database granted it. Over the daily limit, add_xp() gives
 * less than asked, and the screen must show that number.
 */
export function grantedAward(asked: XpAward, granted: number): XpAward {
  return granted >= asked.total
    ? asked
    : { total: granted, lines: [{ label: "Daily XP limit reached", xp: granted }] };
}

/* ── Streak freeze ──────────────────────────────────────────────────────── */

/** A freeze refills this many days after it was last used. */
export const STREAK_FREEZE_COOLDOWN_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
export function dayDiff(a: string, b: string): number {
  return Math.round((new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / DAY_MS);
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface StreakInput {
  current: number;
  longest: number;
  lastStudyDate: string | null;
  /** Day the freeze was last spent, or null. Ignored when freezes are unsupported. */
  lastFreezeDate: string | null;
  /** False until migration 0022 adds user_streaks.last_freeze_date. */
  freezeSupported: boolean;
}

export interface StreakResult {
  current: number;
  longest: number;
  /** The missed day the freeze covered, when one was used today. */
  freezeUsedOn: string | null;
}

export function freezeAvailable(lastFreezeDate: string | null, today: string): boolean {
  return !lastFreezeDate || dayDiff(today, lastFreezeDate) >= STREAK_FREEZE_COOLDOWN_DAYS;
}

/**
 * Next streak after studying on `today`. One missed day is covered by a
 * streak freeze, if one is ready; it refills a week after use.
 */
export function nextStreak(s: StreakInput, today: string): StreakResult {
  const cur = Math.max(0, s.current || 0);
  let current: number;
  let freezeUsedOn: string | null = null;

  if (!s.lastStudyDate) {
    current = 1;
  } else {
    const diff = dayDiff(today, s.lastStudyDate);
    if (diff <= 0) current = Math.max(cur, 1);
    else if (diff === 1) current = cur + 1;
    else if (diff === 2 && cur > 0 && s.freezeSupported && freezeAvailable(s.lastFreezeDate, today)) {
      current = cur + 1;
      freezeUsedOn = addDays(today, -1);
    } else current = 1;
  }

  return { current, longest: Math.max(s.longest || 0, current), freezeUsedOn };
}

/**
 * The streak to SHOW. user_streaks is only rewritten when the student studies,
 * so after a break it still holds the old number. A streak is alive if they
 * studied today or yesterday, or if a ready freeze would still cover the one
 * missed day.
 */
export function activeStreak(
  row: { current_streak?: number | null; last_study_date?: string | null; last_freeze_date?: string | null } | null | undefined,
  today: string
): number {
  const current = Math.max(0, Number(row?.current_streak) || 0);
  if (!current || !row?.last_study_date) return 0;
  const gap = dayDiff(today, row.last_study_date);
  if (gap <= 1) return current;
  return gap === 2 && freezeAvailable(row.last_freeze_date ?? null, today) ? current : 0;
}

/** XP needed for the next 500-XP milestone. Always ahead of `xp`. */
export function nextXpMilestone(xp: number): number {
  return (Math.floor(Math.max(0, xp) / 500) + 1) * 500;
}

/* ── Weekly leaderboard ─────────────────────────────────────────────────── */

/** Local Monday 00:00 of the week containing `now`. */
export function weekStart(now = new Date()): Date {
  const d = new Date(now);
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Whole days until the weekly board resets (next Monday 00:00), 1–7. */
export function daysUntilWeeklyReset(now = new Date()): number {
  const next = weekStart(now);
  next.setDate(next.getDate() + 7);
  return Math.max(1, Math.ceil((next.getTime() - now.getTime()) / DAY_MS));
}

/**
 * STUDY ANALYTICS
 * ===============
 * Pure calculations behind the Study Timer page. The page already loads the
 * student's study_sessions, so nothing here reads the database, and every
 * number comes from the same rows as the charts beside it.
 */

import { dayDiff } from "./xpRules";

/** Study seconds per local calendar day (YYYY-MM-DD). */
export type SecondsByDay = Record<string, number>;

export interface StudyMetrics {
  /** Days with any study in the last 30, today included. */
  daysActive: number;
  /** Mean minutes a day over those 30 days, idle days included. */
  avgDailyMinutes: number;
  /** 0–100. */
  productivity: number;
  trend: "improving" | "stable" | "declining";
}

export const DAILY_GOAL_MINUTES = 60;

export function studyMetrics(input: {
  byDay: SecondsByDay;
  today: string;
  /** Days, already checked with activeStreak(). */
  currentStreak: number;
  /** Average quiz accuracy 0–100, or null when no quiz has been taken. */
  avgQuizPct: number | null;
}): StudyMetrics {
  const { byDay, today, currentStreak, avgQuizPct } = input;

  let daysActive = 0;
  let monthSeconds = 0;
  let activeThisWeek = 0;
  let thisWeek = 0;
  let lastWeek = 0;
  for (const [day, seconds] of Object.entries(byDay)) {
    const age = dayDiff(today, day);
    if (age < 0 || age >= 30 || seconds <= 0) continue;
    daysActive++;
    monthSeconds += seconds;
    if (age < 7) { thisWeek += seconds; activeThisWeek++; }
    else if (age < 14) lastWeek += seconds;
  }

  const consistency = Math.min((currentStreak / 30) * 50, 50) + (activeThisWeek / 7) * 50;
  const activity = Math.min((thisWeek / 60 / (DAILY_GOAL_MINUTES * 7)) * 100, 100);
  // With no quiz taken there is no performance to score: weigh the other two
  // parts instead of counting it as 0%.
  const productivity = avgQuizPct === null
    ? (consistency * 0.3 + activity * 0.4) / 0.7
    : consistency * 0.3 + activity * 0.4 + avgQuizPct * 0.3;

  const trend = thisWeek > lastWeek * 1.1 ? "improving" : thisWeek < lastWeek * 0.9 ? "declining" : "stable";

  return {
    daysActive,
    avgDailyMinutes: Math.round(monthSeconds / 60 / 30),
    productivity: Math.round(productivity),
    trend,
  };
}

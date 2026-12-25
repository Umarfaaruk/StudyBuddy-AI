/**
 * LOOKING UP OTHER STUDENTS
 * =========================
 * Other students' `profiles` rows are not readable from the browser: they hold
 * an email, a date of birth and a location, often of someone under 18. These
 * database functions (migration 0023) return only what the friends and
 * leaderboard screens show.
 */
import { supabase } from "@/lib/supabase";

export interface StudentCard {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  total_xp: number;
  current_streak: number;
}

export type StudentMatch = Pick<StudentCard, "id" | "full_name" | "avatar_url">;

/** Match by part of a name, or by an exact email address. Excludes yourself. */
export async function searchStudents(term: string): Promise<StudentMatch[]> {
  const { data, error } = await supabase.rpc("search_students", { p_term: term.trim() });
  if (error) throw error;
  return (data ?? []) as StudentMatch[];
}

export async function getStudentCards(ids: string[]): Promise<StudentCard[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.rpc("get_student_cards", { p_ids: ids });
  if (error) throw error;
  return (data ?? []) as StudentCard[];
}

export type LeaderboardWindow = "today" | "week" | "all";

export interface LeaderboardRow {
  place: number;
  id: string;
  /** Full name for you and your friends, "Ravi K." for everyone else. */
  display_name: string;
  xp: number;
  is_you: boolean;
  /** Everyone with XP in the window, not just the rows returned. */
  participants: number;
}

/** Top 20 by XP, plus your own row when you rank lower (migration 0025). */
export async function getLeaderboard(period: LeaderboardWindow, friendsOnly: boolean): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase.rpc("get_leaderboard", { p_window: period, p_friends_only: friendsOnly });
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

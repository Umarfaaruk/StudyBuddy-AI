import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useStudentExamContext, type SyllabusNode } from "@/lib/examTracks";
import type { PlanItem } from "@/lib/studyPlan";
import type { MockAttemptSummary } from "@/lib/mockTests";

/**
 * EXAM PREP OVERVIEW
 * ==================
 * Everything the /exam-prep hub shows, in one query, built from tables the app
 * already writes to: the diagnostic, the generated study plan, the SM-2 review
 * queue, per-chapter mastery and mock attempts. Nothing here creates new data;
 * the hub's job is to join the existing exam-prep features into one path a
 * student can follow from "just signed up" to "sitting mocks".
 *
 * Every sub-query degrades to an empty value instead of throwing, so one
 * missing table or policy shows as "not started" for that step rather than
 * blanking the whole page.
 */

/** Below this mastery a chapter counts as weak. Mirrors studyPlan.ts. */
export const WEAK_MASTERY = 50;

export interface SubjectProgress {
  id: string;
  name: string;
  chapters: number;
  /** Chapters with at least one answered question. */
  practised: number;
  /** Mean mastery across practised chapters, 0-100. Null if none practised. */
  mastery: number | null;
}

export interface WeakChapter {
  syllabusNodeId: string;
  name: string;
  subject: string | null;
  mastery: number;
  questionsSeen: number;
}

export interface ExamPrepOverview {
  diagnostic: { completedAt: string; pct: number } | null;
  plan: { items: PlanItem[]; today: PlanItem[]; upcoming: PlanItem[] } | null;
  dueReviews: number;
  /** Most overdue concept, so "Review N due" can open it directly. */
  firstDueNodeId: string | null;
  mocks: { available: number; attempts: MockAttemptSummary[] };
  subjects: SubjectProgress[];
  weakChapters: WeakChapter[];
  totalChapters: number;
  practisedChapters: number;
  /** 0-100 composite; null until the student has any signal at all. */
  readiness: number | null;
}

/** Local YYYY-MM-DD, matching how the plan generator labels its days. */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function safe<T>(fn: () => PromiseLike<{ data: T | null; error: unknown }>, fallback: T): Promise<T> {
  try {
    const { data, error } = await fn();
    if (error) {
      console.warn("[examPrep] query failed:", error);
      return fallback;
    }
    return data ?? fallback;
  } catch (err) {
    console.warn("[examPrep] query threw:", err);
    return fallback;
  }
}

/**
 * Readiness blends what we know, weighted by how much it predicts exam marks:
 * mock performance (if any) counts most, then mastery on practised chapters,
 * then how much of the syllabus has been touched at all. A student who has
 * mastered three chapters out of fifty is not 90% ready, so coverage caps the
 * mastery signal.
 */
export function computeReadiness(input: {
  meanMastery: number | null;
  coverage: number; // 0-1
  latestMockScore: number | null;
  diagnosticPct: number | null;
}): number | null {
  const { meanMastery, coverage, latestMockScore, diagnosticPct } = input;
  const parts: Array<[number, number]> = [];
  if (latestMockScore !== null) parts.push([latestMockScore, 0.45]);
  if (meanMastery !== null) parts.push([meanMastery * Math.min(1, 0.3 + coverage), 0.4]);
  else if (diagnosticPct !== null) parts.push([diagnosticPct, 0.4]);
  parts.push([coverage * 100, 0.15]);

  if (latestMockScore === null && meanMastery === null && diagnosticPct === null) return null;

  const weight = parts.reduce((s, [, w]) => s + w, 0);
  const score = parts.reduce((s, [v, w]) => s + v * w, 0) / weight;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function useExamPrepOverview() {
  const { user } = useAuth();
  const { data: examCtx } = useStudentExamContext();
  const trackId = examCtx?.examTrackId ?? null;

  return useQuery({
    queryKey: ["exam-prep-overview", user?.uid, trackId],
    enabled: !!user && !!trackId,
    staleTime: 1000 * 60 * 2,
    queryFn: async (): Promise<ExamPrepOverview> => {
      const uid = user!.uid;
      const track = trackId!;
      const nowIso = new Date().toISOString();

      const [nodes, mastery, diag, plans, due, mockTests, attempts] = await Promise.all([
        safe<SyllabusNode[]>(
          () =>
            supabase
              .from("syllabus_nodes")
              .select("id, exam_track_id, parent_id, level, name, code, position, weightage, content")
              .eq("exam_track_id", track)
              .in("level", ["subject", "chapter"])
              .order("position"),
          []
        ),
        safe<Array<{ syllabus_node_id: string; mastery_score: number; questions_seen: number }>>(
          () =>
            supabase
              .from("syllabus_mastery")
              .select("syllabus_node_id, mastery_score, questions_seen")
              .eq("user_id", uid),
          []
        ),
        safe<{ correct_count: number; total_questions: number; completed_at: string } | null>(
          () =>
            supabase
              .from("diagnostic_sessions")
              .select("correct_count, total_questions, completed_at")
              .eq("user_id", uid)
              .eq("status", "completed")
              .order("completed_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          null
        ),
        safe<Array<{ schedule: PlanItem[] | null }>>(
          () =>
            supabase
              .from("study_plans")
              .select("schedule")
              .eq("user_id", uid)
              .eq("plan_type", "diagnostic")
              .limit(1),
          []
        ),
        (async () => {
          try {
            const { data, count, error } = await supabase
              .from("concept_reviews")
              .select("syllabus_node_id", { count: "exact" })
              .eq("user_id", uid)
              .lte("next_due_at", nowIso)
              .order("next_due_at", { ascending: true })
              .limit(1);
            if (error) return { count: 0, firstNodeId: null };
            return { count: count ?? 0, firstNodeId: (data?.[0]?.syllabus_node_id as string) ?? null };
          } catch {
            return { count: 0, firstNodeId: null };
          }
        })(),
        safe<Array<{ id: string }>>(
          () => supabase.from("mock_tests").select("id").eq("exam_track_id", track).eq("is_active", true),
          []
        ),
        safe<MockAttemptSummary[]>(
          () =>
            supabase
              .from("mock_test_attempts")
              .select("id, mock_test_id, score, percentile, correct_count, total_questions, submitted_at, duration_seconds")
              .eq("user_id", uid)
              .eq("status", "completed")
              .order("submitted_at", { ascending: true }),
          []
        ),
      ]);

      // ── Syllabus coverage and per-subject mastery ──────────────────────────
      const subjectsById = new Map<string, SyllabusNode>();
      const chapters: SyllabusNode[] = [];
      for (const n of nodes) {
        if (n.level === "subject") subjectsById.set(n.id, n);
        else chapters.push(n);
      }
      const masteryByNode = new Map(mastery.map((m) => [m.syllabus_node_id, m]));
      const chapterIds = new Set(chapters.map((c) => c.id));

      const subjects: SubjectProgress[] = [...subjectsById.values()].map((s) => {
        const own = chapters.filter((c) => c.parent_id === s.id);
        const seen = own
          .map((c) => masteryByNode.get(c.id))
          .filter((m): m is NonNullable<typeof m> => !!m && m.questions_seen > 0);
        return {
          id: s.id,
          name: s.name,
          chapters: own.length,
          practised: seen.length,
          mastery: seen.length
            ? Math.round(seen.reduce((sum, m) => sum + m.mastery_score, 0) / seen.length)
            : null,
        };
      });

      const practisedRows = mastery.filter((m) => chapterIds.has(m.syllabus_node_id) && m.questions_seen > 0);
      const practisedChapters = practisedRows.length;
      const totalChapters = chapters.length;
      const meanMastery = practisedRows.length
        ? practisedRows.reduce((s, m) => s + m.mastery_score, 0) / practisedRows.length
        : null;

      const weakChapters: WeakChapter[] = practisedRows
        .filter((m) => m.mastery_score < WEAK_MASTERY)
        .sort((a, b) => a.mastery_score - b.mastery_score)
        .slice(0, 6)
        .map((m) => {
          const node = chapters.find((c) => c.id === m.syllabus_node_id);
          return {
            syllabusNodeId: m.syllabus_node_id,
            name: node?.name ?? "Chapter",
            subject: node?.parent_id ? subjectsById.get(node.parent_id)?.name ?? null : null,
            mastery: m.mastery_score,
            questionsSeen: m.questions_seen,
          };
        });

      // ── Study plan ────────────────────────────────────────────────────────
      const schedule = Array.isArray(plans[0]?.schedule) ? (plans[0]!.schedule as PlanItem[]) : null;
      const today = todayIso();
      const plan = schedule
        ? {
            items: schedule,
            today: schedule.filter((i) => i.date === today),
            upcoming: schedule.filter((i) => i.date > today).slice(0, 6),
          }
        : null;

      const diagnostic = diag
        ? {
            completedAt: diag.completed_at,
            pct: diag.total_questions > 0 ? Math.round((diag.correct_count / diag.total_questions) * 100) : 0,
          }
        : null;

      const latest = attempts[attempts.length - 1];
      const latestMockScore = latest?.score != null ? Number(latest.score) : null;

      return {
        diagnostic,
        plan,
        dueReviews: due.count,
        firstDueNodeId: due.firstNodeId,
        mocks: { available: mockTests.length, attempts },
        subjects,
        weakChapters,
        totalChapters,
        practisedChapters,
        readiness: computeReadiness({
          meanMastery,
          coverage: totalChapters ? practisedChapters / totalChapters : 0,
          latestMockScore,
          diagnosticPct: diagnostic?.pct ?? null,
        }),
      };
    },
  });
}

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useStudentExamContext, type SyllabusNode } from "@/lib/examTracks";
import type { PlanItem } from "@/lib/studyPlan";
import type { MockAttemptSummary } from "@/lib/mockTests";
import { computeReadiness } from "@/lib/readiness";
import { toDateKey } from "@/lib/utils";

export { computeReadiness };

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

/** Today's local calendar date as YYYY-MM-DD (not UTC, which can be tomorrow). */
function todayIso(): string {
  return toDateKey(new Date());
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

export function useExamPrepOverview() {
  const { user } = useAuth();
  const { data: examCtx } = useStudentExamContext();
  const trackId = examCtx?.examTrackId ?? null;

  return useQuery({
    queryKey: ["exam-prep-overview", user?.uid, trackId],
    enabled: !!user && !!trackId,
    // Practice, the diagnostic and mocks all change what this shows, so refetch
    // whenever the hub opens instead of reusing a snapshot from minutes ago.
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async (): Promise<ExamPrepOverview> => {
      const uid = user!.uid;
      const track = trackId!;
      const nowIso = new Date().toISOString();

      const [nodes, mastery, diag, plans, dueNodeIds, mockTests, allAttempts] = await Promise.all([
        safe<SyllabusNode[]>(
          () =>
            supabase
              .from("syllabus_nodes")
              .select("id, exam_track_id, parent_id, level, name, code, position, weightage, content")
              .eq("exam_track_id", track)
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
              .eq("exam_track_id", track)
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
            // Filter by exam in the query (inner join), so the limit applies
            // to this exam's reviews and older ones from another exam can't
            // crowd them out.
            const { data, error } = await supabase
              .from("concept_reviews")
              .select("syllabus_node_id, syllabus_nodes!inner(exam_track_id)")
              .eq("user_id", uid)
              .eq("syllabus_nodes.exam_track_id", track)
              .lte("next_due_at", nowIso)
              .order("next_due_at", { ascending: true })
              .limit(500);
            if (error) return [] as string[];
            return (data ?? []).map((r: { syllabus_node_id: string }) => r.syllabus_node_id);
          } catch {
            return [] as string[];
          }
        })(),
        // All of this track's tests (inactive too), so past attempts on a
        // retired paper still count toward this exam and no other.
        safe<Array<{ id: string; is_active: boolean }>>(
          () => supabase.from("mock_tests").select("id, is_active").eq("exam_track_id", track),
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
        else if (n.level === "chapter") chapters.push(n);
      }
      const masteryByNode = new Map(mastery.map((m) => [m.syllabus_node_id, m]));
      const chapterIds = new Set(chapters.map((c) => c.id));

      // trackNodeIds includes topic nodes, so topic-level reviews and plan
      // blocks of this exam count too.
      // Everything below counts only toward the selected exam: after a switch
      // from JEE to NEET, JEE reviews, plan blocks and mocks must not mark NEET
      // steps done or link to JEE chapters (practice would find no questions).
      const trackNodeIds = new Set(nodes.map((n) => n.id));
      const due = dueNodeIds.filter((id) => trackNodeIds.has(id));
      const trackMockIds = new Set(mockTests.map((m) => m.id));
      const attempts = allAttempts.filter((a) => a.mock_test_id && trackMockIds.has(a.mock_test_id));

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
      const rawSchedule = Array.isArray(plans[0]?.schedule) ? (plans[0]!.schedule as PlanItem[]) : null;
      const scoped = rawSchedule?.filter((i) => trackNodeIds.has(i.syllabusNodeId)) ?? null;
      const schedule = scoped && scoped.length ? scoped : null;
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
        dueReviews: due.length,
        firstDueNodeId: due[0] ?? null,
        mocks: { available: mockTests.filter((m) => m.is_active).length, attempts },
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

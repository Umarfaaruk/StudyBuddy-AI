import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2, History, ExternalLink, Target } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { retrieveExamContext } from "@/lib/examRetrieval";
import { isOfficialSource, pyqLabel } from "@/lib/pyq";
import { officialPapersLink, type PlanDayView } from "@/lib/planDay";

/**
 * What opens when a student taps a day in the Study Planner: that day's topic,
 * why it is in the plan, and the past / bank questions for it.
 *
 * Questions come from our own question bank. Real previous-year questions
 * (is_pyq) are listed first with their year; bank questions are labelled as
 * practice so nothing is passed off as a past paper when it isn't one.
 */

interface DayQuestion {
  id: string;
  question_text: string;
  is_pyq: boolean;
  pyq_year: number | null;
  pyq_session: string | null;
  /** Official paper link. Absent when the question came from text search. */
  source?: string | null;
}

const QUESTION_LIMIT = 5;

async function fetchDayQuestions(
  examTrackId: string | null,
  day: PlanDayView
): Promise<DayQuestion[]> {
  if (!examTrackId) return [];

  if (day.syllabusNodeId) {
    // The node may be a chapter whose questions sit on its topics, so include
    // the direct children too.
    const { data: children } = await supabase
      .from("syllabus_nodes")
      .select("id")
      .eq("parent_id", day.syllabusNodeId);
    const nodeIds = [day.syllabusNodeId, ...((children ?? []) as { id: string }[]).map((c) => c.id)];

    const { data, error } = await supabase
      .from("questions")
      .select("id, question_text, is_pyq, pyq_year, pyq_session, source")
      .eq("exam_track_id", examTrackId)
      .eq("status", "published")
      .in("syllabus_node_id", nodeIds)
      .order("is_pyq", { ascending: false })
      .order("pyq_year", { ascending: false, nullsFirst: false })
      .limit(QUESTION_LIMIT);
    if (error) throw error;
    return (data ?? []) as DayQuestion[];
  }

  // AI-written days have no syllabus link: search the bank by the day's text.
  const ctx = await retrieveExamContext(examTrackId, [day.title, ...day.tasks].join(" "));
  return [...ctx.questions]
    .sort((a, b) => Number(b.is_pyq) - Number(a.is_pyq))
    .slice(0, QUESTION_LIMIT);
}

function originLabel(q: DayQuestion): string {
  return q.is_pyq ? pyqLabel(q) : "Practice";
}

export default function PlanDayDetail({
  day,
  examTrackId,
}: {
  day: PlanDayView;
  examTrackId: string | null;
}) {
  const { data: questions, isLoading, isError } = useQuery({
    queryKey: ["plan-day-questions", examTrackId, day.syllabusNodeId, day.title],
    queryFn: () => fetchDayQuestions(examTrackId, day),
    staleTime: 1000 * 60 * 10,
  });

  const official = officialPapersLink(examTrackId);
  const hasPyq = (questions ?? []).some((q) => q.is_pyq);

  return (
    <div className="mt-4 pt-3 border-t border-border space-y-4" onClick={(e) => e.stopPropagation()}>
      {(day.subject || day.reason) && (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Target className="h-3.5 w-3.5 text-primary" /> Today's topic
          </div>
          <p className="text-sm text-foreground">
            {day.subject ? `${day.subject} › ` : ""}{day.title}
          </p>
          {day.reason && <p className="text-xs text-muted-foreground">{day.reason}</p>}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <History className="h-3.5 w-3.5 text-primary" /> Previous year & practice questions
        </div>

        {!examTrackId ? (
          <p className="text-xs text-muted-foreground">
            Pick your exam in <Link to="/onboarding" className="text-primary hover:underline">onboarding</Link> to see questions for this topic.
          </p>
        ) : isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading questions…
          </div>
        ) : isError ? (
          <p className="text-xs text-muted-foreground">Couldn't load questions right now. Try again in a moment.</p>
        ) : questions && questions.length > 0 ? (
          <ul className="space-y-2">
            {questions.map((q) => (
              <li key={q.id} className="text-sm bg-muted/40 rounded-lg px-3 py-2">
                <span className={`mr-2 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                  q.is_pyq ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                }`}>
                  {originLabel(q)}
                </span>
                <span className="text-foreground">
                  {q.question_text.length > 220 ? `${q.question_text.slice(0, 220)}…` : q.question_text}
                </span>
                {q.is_pyq && isOfficialSource(q.source) && (
                  <a
                    href={q.source!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Open official paper
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No questions for this topic in our bank yet.</p>
        )}

        {examTrackId && !isLoading && !hasPyq && (
          <p className="text-[11px] text-muted-foreground">
            Previous year papers for this topic aren't in our bank yet.
            {official ? " You can get them from the official site below." : ""}
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {day.syllabusNodeId && (
            <Link
              to={`/practice/${day.syllabusNodeId}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-success hover:text-success/80 bg-success/10 hover:bg-success/20 px-3 py-1.5 rounded-lg transition-all"
            >
              Practice this topic
            </Link>
          )}
          {official && (
            <a
              href={official.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-lg transition-all"
            >
              <ExternalLink className="h-3.5 w-3.5" /> {official.label}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Trophy, RotateCcw, ArrowRight, Target, TrendingUp, Zap } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { must, DbWriteError } from "@/lib/dbWrite";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { quizXp, grantedAward, type XpAward } from "@/lib/xpRules";
import { addXp } from "@/lib/addXp";

/**
 * Identify a question set, so retaking the SAME quiz (React Query re-serves a
 * generated quiz for 10 minutes) only pays for answers beyond your best.
 */
function quizFingerprint(questions: { question?: string }[]): string {
  const text = questions.map((q) => (q?.question ?? "").trim().toLowerCase()).join("|");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const bestKey = (uid: string, fp: string) => `sb_quiz_best:${uid}:${fp}`;

function readBest(uid: string, fp: string): { correct: number; pct: number } | null {
  try {
    const raw = localStorage.getItem(bestKey(uid, fp));
    if (!raw) return null;
    const v = JSON.parse(raw);
    return typeof v?.correct === "number" && typeof v?.pct === "number" ? v : null;
  } catch { return null; }
}

function writeBest(uid: string, fp: string, correct: number, pct: number) {
  try {
    const prev = readBest(uid, fp);
    if (prev && prev.correct >= correct) return;
    localStorage.setItem(bestKey(uid, fp), JSON.stringify({ correct, pct, at: Date.now() }));
  } catch { /* storage full or blocked: retakes just pay as first attempts */ }
}

/** The XP shown for an attempt, kept for a refresh of this tab. */
const awardKey = (attemptId: string) => `sb_quiz_award:${attemptId}`;

function readAward(attemptId: string): XpAward | null {
  try {
    const raw = sessionStorage.getItem(awardKey(attemptId));
    return raw ? (JSON.parse(raw) as XpAward) : null;
  } catch { return null; }
}

function writeAward(attemptId: string, award: XpAward) {
  try { sessionStorage.setItem(awardKey(attemptId), JSON.stringify(award)); } catch { /* the insert's unique id still guards */ }
}

const QuizResults = () => {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const saved = useRef(false);

  const score = state?.score ?? 0;
  const total = state?.total ?? 0;
  const topicTitle = state?.topicTitle ?? "Quiz";
  const topicId = state?.topicId;
  const quizId = state?.quizId;
  const questions = state?.questions ?? [];
  const answers = state?.answers ?? [];
  const timeSeconds = state?.timeSeconds ?? 0;
  const attemptId: string | undefined = state?.attemptId;
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  // XP is decided after reading the previous best and the topic's history.
  const [award, setAward] = useState<XpAward | null>(null);

  // Save attempt + award XP + update topic progress
  useEffect(() => {
    if (!user || saved.current || total === 0) return;
    saved.current = true;

    const save = async () => {
      // The browser keeps this page's state across a refresh, so without this
      // every reload saved the quiz, and paid for it, once more.
      const shown = attemptId ? readAward(attemptId) : null;
      if (shown) { setAward(shown); return; }

      try {
        // Read the topic's history BEFORE this attempt changes it: it decides
        // the weak-chapter bonus and is reused for the progress update below.
        const existing = topicId
          ? (await supabase
              .from("topic_progress")
              .select("*")
              .eq("user_id", user.uid)
              .eq("topic_id", topicId)
              .maybeSingle()).data
          : null;

        const fp = questions.length > 0 ? quizFingerprint(questions) : null;
        const prevBest = fp ? readBest(user.uid, fp) : null;
        const computed = quizXp({
          correct: score,
          total,
          prevBestCorrect: prevBest?.correct ?? null,
          prevBestPct: prevBest?.pct ?? null,
          prevTopicAvgPct: existing && (existing.quiz_count || 0) > 0 ? Number(existing.avg_quiz_score ?? 0) : null,
        });
        const xp = computed.total;
        // Save quiz attempt. Through must() so a rejected insert is a real
        // error: this runs once (saved.current guards re-entry), so a silent
        // failure meant the attempt, its XP and its topic progress were gone
        // for good with nothing but a console line to show for it.
        await must(supabase.from("quiz_attempts").insert({
          ...(attemptId ? { id: attemptId } : {}),
          user_id: user.uid,
          topic_id: topicId || null,
          quiz_id: quizId || null,
          topic_title: topicTitle,
          score,
          total_questions: total,
          xp_awarded: xp,
        }), "save your quiz result");

        // The attempt is saved by now, so a failed award shows 0 XP rather than
        // telling the student their score was lost.
        const granted = xp > 0
          ? await addXp(xp, "quiz").catch((e) => { console.warn("[QuizResults] XP award failed:", e); return null; })
          : 0;

        if (fp) writeBest(user.uid, fp, score, pct);
        const finalAward = granted == null ? { total: 0, lines: [] } : grantedAward(computed, granted);
        setAward(finalAward);
        if (attemptId) writeAward(attemptId, finalAward);

        // Update topic_progress if we have a topicId
        if (topicId) {
          const scorePct = total > 0 ? (score / total) * 100 : 0;

          if (existing) {
            const newCount = (existing.quiz_count || 0) + 1;
            const newAvg = ((Number(existing.avg_quiz_score || 0) * (existing.quiz_count || 0)) + scorePct) / newCount;
            const mastery = Math.round(newAvg * 0.7 + (existing.lessons_completed > 0 ? 30 : 0));
            await supabase.from("topic_progress").update({
              quiz_count: newCount,
              avg_quiz_score: Math.round(newAvg),
              mastery_score: mastery,
              updated_at: new Date().toISOString(),
            }).eq("user_id", user.uid).eq("topic_id", topicId);
          } else {
            const mastery = Math.round(scorePct * 0.7);
            await supabase.from("topic_progress").insert({
              user_id: user.uid,
              topic_id: topicId,
              quiz_count: 1,
              avg_quiz_score: Math.round(scorePct),
              mastery_score: mastery,
            });
          }
        }

        for (const key of [
          "quizStats", "totalXp", "profile", "my-profile", "leaderboard", "topics",
          "profile-stats", "achievement-stats", "continueLearning", "detailed-subject-progress",
        ]) queryClient.invalidateQueries({ queryKey: [key] });
      } catch (error) {
        setAward((a) => a ?? { total: 0, lines: [] });
        // Already saved by an earlier visit to this page.
        if (error instanceof DbWriteError && error.code === "23505") return;
        console.error("[QuizResults] Save error:", error);
        // The score on screen is real, but it is not in the database — say so
        // rather than letting the student believe it was recorded.
        toast.error("Your score is shown below but couldn't be saved. Check your connection.");
      }
    };
    save();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per result (saved.current)
  }, [user, total, topicId, quizId, topicTitle, score, pct]);

  // Redirect if no quiz data — must be in useEffect, not during render
  useEffect(() => {
    if (total === 0) {
      navigate("/quiz", { replace: true });
    }
  }, [total, navigate]);

  if (total === 0) {
    return null;
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}m ${sec}s`;
  };

  return (
    <div className="p-6 md:p-8 max-w-2xl mx-auto space-y-6">
      <div className="text-center space-y-4">
        <div className="inline-flex h-16 w-16 rounded-2xl bg-secondary items-center justify-center">
          <Trophy className={`h-8 w-8 ${pct >= 70 ? "text-accent" : "text-muted-foreground"}`} />
        </div>
        <h1 className="text-2xl font-bold text-foreground">
          {pct >= 80 ? "Excellent!" : pct >= 50 ? "Good effort!" : "Keep practicing!"}
        </h1>
        <p className="text-muted-foreground text-sm">You completed the {topicTitle} quiz</p>
      </div>

      <div className="bg-card border border-border rounded-xl p-6 text-center">
        <div className="text-5xl font-bold text-accent">{pct}%</div>
        <div className="text-sm text-muted-foreground mt-2">{score} out of {total} correct</div>
        <div className="h-2 bg-muted rounded-full overflow-hidden mt-4 max-w-xs mx-auto">
          <div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { icon: Target, label: "Accuracy", value: `${pct}%` },
          { icon: Zap, label: "XP Earned", value: award ? `+${award.total}` : "…" },
          { icon: TrendingUp, label: "Time", value: formatTime(timeSeconds) },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border rounded-xl p-4 text-center">
            <s.icon className="h-4 w-4 text-accent mx-auto mb-2" />
            <div className="text-lg font-bold text-foreground">{s.value}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Where the XP came from: it pays for correct answers and improvement,
          so a retake of the same quiz only earns for beating your best. */}
      {award && (
        <div className="bg-card border border-border rounded-xl p-4 text-sm">
          {award.lines.length > 0 ? (
            <ul className="space-y-1">
              {award.lines.map((l) => (
                <li key={l.label} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{l.label}</span>
                  <span className="font-semibold text-foreground">+{l.xp} XP</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-center">
              No new XP this time. XP comes from new correct answers, so beat your best score on this quiz to earn more.
            </p>
          )}
        </div>
      )}

      {/* Review wrong answers */}
      {questions.length > 0 && score < total && (
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="text-sm font-semibold text-foreground">Review Mistakes</div>
          {questions.map((q: any, i: number) => {
            if (answers[i] === q.correct) return null;
            return (
              <div key={i} className="border-t border-border pt-3 space-y-1">
                <p className="text-sm text-foreground font-medium">{q.question}</p>
                <p className="text-xs text-destructive">Your answer: {q.options[answers[i]] ?? "Skipped"}</p>
                <p className="text-xs text-accent">Correct: {q.options[q.correct]}</p>
                {q.explanation && <p className="text-xs text-muted-foreground italic">{q.explanation}</p>}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex gap-3">
        <Link to="/quiz" className="flex-1">
          <Button variant="outline" className="w-full gap-2">
            <RotateCcw className="h-4 w-4" /> New Quiz
          </Button>
        </Link>
        <Link to="/dashboard" className="flex-1">
          <Button className="w-full bg-navy text-highlight hover:bg-navy/90 gap-2">
            Dashboard <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
};

export default QuizResults;

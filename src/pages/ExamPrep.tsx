import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Stethoscope, CalendarDays, Repeat, FileText, CheckCircle2, ArrowRight,
  Target, Flame, BookOpen, Loader2, GraduationCap, TrendingUp, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStudentExamContext } from "@/lib/examTracks";
import { useExamPrepOverview, type ExamPrepOverview } from "@/lib/examPrep";
import { dashboardCopy, fillCopy } from "@/content/examPrepCopy";
import { StaggerContainer, StaggerItem } from "@/components/motion/FadeIn";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import ExamSettingsCard from "@/components/ExamSettingsCard";

/** Plan dates are local calendar days; `new Date("YYYY-MM-DD")` would read them as UTC. */
function planDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * EXAM PREP HUB
 * =============
 * The diagnostic, the study plan, the review queue and mock tests each worked
 * on their own, but nothing told a student what order to use them in or how
 * close they were to ready. This page is that thread: one readiness number,
 * a four-step path with the next step highlighted, where each subject stands,
 * and the chapters to fix first.
 */

type StepState = "done" | "next" | "todo";

interface Step {
  key: string;
  title: string;
  description: string;
  icon: typeof Stethoscope;
  to: string;
  cta: string;
  state: StepState;
  meta?: string;
}

function buildSteps(o: ExamPrepOverview): Step[] {
  const hasDiag = !!o.diagnostic;
  const hasPlan = !!o.plan?.items.length;
  const practised = o.practisedChapters > 0;
  const mockCount = o.mocks.attempts.length;

  const raw: Omit<Step, "state">[] = [
    {
      key: "diagnostic",
      title: "Find your weak chapters",
      description: "A 20-question adaptive diagnostic across your syllabus.",
      icon: Stethoscope,
      to: "/diagnostic",
      cta: hasDiag ? "Retake" : "Start diagnostic",
      meta: hasDiag ? `Scored ${o.diagnostic!.pct}%` : undefined,
    },
    {
      key: "plan",
      title: "Follow your study plan",
      description: "Day-by-day blocks built from your diagnostic and exam date.",
      icon: CalendarDays,
      // The results page only renders straight after a diagnostic (it reads
      // router state), so the saved plan is shown on this page instead.
      to: hasPlan ? "#plan" : "/diagnostic",
      cta: hasPlan ? "View plan" : "Build plan",
      meta: hasPlan ? `${o.plan!.items.length} blocks scheduled` : undefined,
    },
    {
      key: "practice",
      title: "Practise and revise daily",
      description: "Drill weak chapters; spaced revision brings back what you're forgetting.",
      icon: Repeat,
      to: o.firstDueNodeId
        ? `/practice/${o.firstDueNodeId}`
        : o.weakChapters[0]
          ? `/practice/${o.weakChapters[0].syllabusNodeId}`
          : o.plan?.today[0]
            ? `/practice/${o.plan.today[0].syllabusNodeId}`
            : "/quiz",
      cta: o.dueReviews > 0 ? `Review ${o.dueReviews} due` : "Practise now",
      meta: practised ? `${o.practisedChapters}/${o.totalChapters} chapters` : undefined,
    },
    {
      key: "mocks",
      title: "Sit full mock tests",
      description: "Timed, exam-condition papers. Track your score trend.",
      icon: FileText,
      to: "/mock",
      cta: mockCount ? "Take another" : "Start a mock",
      meta: mockCount
        ? `${mockCount} attempt${mockCount === 1 ? "" : "s"}`
        : o.mocks.available
          ? `${o.mocks.available} available`
          : undefined,
    },
  ];

  const done = [hasDiag, hasPlan, practised, mockCount > 0];
  const nextIdx = done.findIndex((d) => !d);
  return raw.map((s, i) => ({
    ...s,
    state: done[i] ? "done" : i === nextIdx ? "next" : "todo",
  }));
}

function ReadinessRing({ value }: { value: number | null }) {
  const reduced = usePrefersReducedMotion();
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = value ?? 0;
  const tone = pct >= 70 ? "text-success" : pct >= 40 ? "text-sky-400" : "text-amber-400";

  return (
    <div className="relative h-36 w-36 flex-shrink-0" role="img" aria-label={value === null ? "Readiness not measured yet" : `Readiness ${pct} percent`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} className="stroke-white/10" strokeWidth="10" fill="none" />
        <motion.circle
          cx="60" cy="60" r={r}
          className={`${tone} stroke-current`}
          strokeWidth="10" strokeLinecap="round" fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (c * pct) / 100 }}
          transition={{ duration: reduced ? 0 : 1.2, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold text-white tabular-nums">{value === null ? "—" : `${pct}%`}</span>
        <span className="text-[11px] uppercase tracking-wider text-white/60">Readiness</span>
      </div>
    </div>
  );
}

function StepCard({ step, index }: { step: Step; index: number }) {
  const Icon = step.icon;
  const isNext = step.state === "next";
  const isDone = step.state === "done";
  const cls = `group relative block h-full rounded-2xl border p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${
        isNext
          ? "border-primary/50 bg-primary/5 shadow-md shadow-primary/10"
          : "border-border bg-card hover:border-primary/30"
      }`;
  const body = (
    <>
      {isNext && (
        <span className="absolute -top-2.5 left-5 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground">
          Next step
        </span>
      )}
      <div className="flex items-center justify-between mb-3">
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110 ${
          isDone ? "bg-success/10" : isNext ? "bg-primary" : "bg-muted"
        }`}>
          {isDone ? (
            <CheckCircle2 className="h-5 w-5 text-success" />
          ) : (
            <Icon className={`h-5 w-5 ${isNext ? "text-primary-foreground" : "text-muted-foreground"}`} />
          )}
        </div>
        <span className="text-xs font-semibold text-muted-foreground">Step {index + 1}</span>
      </div>
      <h3 className="text-sm font-bold text-foreground">{step.title}</h3>
      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{step.description}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground truncate">{step.meta ?? ""}</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary flex-shrink-0">
          {step.cta}
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </>
  );
  return step.to.startsWith("#") ? (
    <a href={step.to} className={cls}>{body}</a>
  ) : (
    <Link to={step.to} className={cls}>{body}</Link>
  );
}

const ExamPrep = () => {
  const { data: examCtx, isLoading: ctxLoading } = useStudentExamContext();
  const { data: o, isLoading, isError, refetch } = useExamPrepOverview();
  const [editing, setEditing] = useState(false);

  if (ctxLoading || (examCtx?.examTrackId && isLoading)) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!examCtx?.track) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
          <GraduationCap className="h-7 w-7 text-primary" />
        </div>
        <h1 className="text-xl font-bold text-foreground">Pick your exam first</h1>
        <p className="text-sm text-muted-foreground">{dashboardCopy.noExamSet}.</p>
        {/* Picked right here. Sending an onboarded student to /onboarding made
            them redo the whole questionnaire just to set an exam. */}
        <div className="text-left">
          <ExamSettingsCard />
        </div>
      </div>
    );
  }

  if (isError || !o) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-foreground">Couldn&rsquo;t load your prep</h1>
        <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
        <Button onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }

  const { track, daysRemaining } = examCtx;
  const steps = buildSteps(o);
  const coveragePct = o.totalChapters ? Math.round((o.practisedChapters / o.totalChapters) * 100) : 0;
  const latestMock = o.mocks.attempts[o.mocks.attempts.length - 1];

  return (
    <div className="max-w-5xl mx-auto py-6 md:py-8 space-y-8">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#13213f] to-[#1d4ed8]/70 p-6 md:p-8 text-white"
      >
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-primary/30 blur-3xl animate-blob" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 h-60 w-60 rounded-full bg-cyan-400/20 blur-3xl animate-blob [animation-delay:4s]" />
        <div className="relative flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex-1 space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" /> Exam Prep
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
              {daysRemaining === null
                ? `Your ${track.name} prep`
                : fillCopy(dashboardCopy.countdownLabel(daysRemaining), { exam: track.name })}
            </h1>
            <p className="text-sm text-white/70 max-w-md">
              {o.readiness === null
                ? "Take the diagnostic to get your readiness score and a plan built around your exam date."
                : "Readiness blends your mock scores, chapter mastery and how much of the syllabus you've covered."}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Stat icon={BookOpen} label="Syllabus covered" value={`${coveragePct}%`} />
              <Stat icon={Flame} label="Due for revision" value={String(o.dueReviews)} />
              <Stat
                icon={TrendingUp}
                label="Last mock"
                value={latestMock?.score != null ? `${Math.round(Number(latestMock.score))}%` : "—"}
              />
            </div>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-block text-xs font-medium text-white/80 underline underline-offset-4 hover:text-white"
            >
              {daysRemaining === null ? "Set your exam date for a countdown" : "Change exam or date"}
            </button>
          </div>
          <ReadinessRing value={o.readiness} />
        </div>
      </motion.section>

      {editing && <ExamSettingsCard onDone={() => setEditing(false)} />}

      {/* ── The path ─────────────────────────────────────────────────────── */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Target className="h-4 w-4 text-primary" /> Your prep path
        </h2>
        <StaggerContainer className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-2">
          {steps.map((s, i) => (
            <StaggerItem key={s.key} className="h-full">
              <StepCard step={s} index={i} />
            </StaggerItem>
          ))}
        </StaggerContainer>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* ── Subjects ───────────────────────────────────────────────────── */}
        <section className="lg:col-span-3 rounded-2xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-base font-bold text-foreground">Subject mastery</h2>
          {o.subjects.length === 0 ? (
            <p className="text-sm text-muted-foreground">The syllabus for {track.name} is still being added.</p>
          ) : (
            <ul className="space-y-4">
              {o.subjects.map((s, i) => (
                <li key={s.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-foreground">{s.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {s.mastery === null ? "Not started" : `${s.mastery}% · ${s.practised}/${s.chapters} chapters`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                    <motion.div
                      className={`h-full rounded-full ${
                        s.mastery === null ? "bg-muted" : s.mastery >= 70 ? "bg-success" : s.mastery >= 40 ? "bg-primary" : "bg-amber-500"
                      }`}
                      initial={{ width: 0 }}
                      whileInView={{ width: `${s.mastery ?? 0}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.9, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ── Fix first ──────────────────────────────────────────────────── */}
        <section className="lg:col-span-2 rounded-2xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-base font-bold text-foreground">Fix these first</h2>
          {o.weakChapters.length === 0 ? (
            <div className="text-sm text-muted-foreground space-y-3">
              <p>
                {o.practisedChapters === 0
                  ? "No weak chapters yet because nothing has been measured. The diagnostic finds them in about 15 minutes."
                  : "Nothing below 50% mastery. Keep revising and sit a mock to confirm it under time pressure."}
              </p>
              <Button size="sm" variant="outline" asChild>
                <Link to={o.practisedChapters === 0 ? "/diagnostic" : "/mock"}>
                  {o.practisedChapters === 0 ? "Take the diagnostic" : "Start a mock"}
                </Link>
              </Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {o.weakChapters.map((c) => (
                <li key={c.syllabusNodeId}>
                  <Link
                    to={`/practice/${c.syllabusNodeId}`}
                    className="group flex items-center gap-3 rounded-xl border border-border p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <span className="h-9 w-9 rounded-lg bg-amber-500/10 text-amber-600 text-xs font-bold flex items-center justify-center flex-shrink-0 tabular-nums">
                      {c.mastery}%
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground truncate">{c.name}</span>
                      {c.subject && <span className="block text-xs text-muted-foreground">{c.subject}</span>}
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ── Today's plan ───────────────────────────────────────────────── */}
      {o.plan && (
        <section id="plan" className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" /> Today&rsquo;s plan
          </h2>
          {o.plan.today.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing scheduled today.{" "}
              {o.plan.upcoming[0] ? `Next up: ${o.plan.upcoming[0].topic} on ${planDate(o.plan.upcoming[0].date)}.` : "Your plan is complete. Retake the diagnostic to build a fresh one."}
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {o.plan.today.map((item) => (
                <li key={`${item.syllabusNodeId}-${item.date}`}>
                  <Link
                    to={`/practice/${item.syllabusNodeId}`}
                    className="group flex items-start gap-3 rounded-xl border border-border p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <span className={`mt-0.5 h-2 w-2 rounded-full flex-shrink-0 ${
                      item.priority === "critical" ? "bg-amber-500" : item.priority === "high" ? "bg-primary" : "bg-success"
                    }`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{item.topic}</span>
                      <span className="block text-xs text-muted-foreground">{item.minutes} min · {item.reason}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {o.plan.upcoming.length > 0 && (
            <div className="pt-2 border-t border-border">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Coming up</h3>
              <ul className="divide-y divide-border">
                {o.plan.upcoming.map((item) => (
                  <li key={`${item.syllabusNodeId}-${item.date}`} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-16 flex-shrink-0 text-xs text-muted-foreground tabular-nums">
                      {planDate(item.date)}
                    </span>
                    <span className="flex-1 min-w-0 truncate text-foreground">{item.topic}</span>
                    <span className="text-xs text-muted-foreground flex-shrink-0">{item.minutes} min</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

function Stat({ icon: Icon, label, value }: { icon: typeof BookOpen; label: string; value: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
      <Icon className="h-4 w-4 text-white/70" />
      <span className="text-xs text-white/60">{label}</span>
      <span className="text-sm font-bold tabular-nums">{value}</span>
    </div>
  );
}

export default ExamPrep;

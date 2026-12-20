/**
 * STUDY PLAN DAY SHAPES
 * =====================
 * `study_plans.schedule` holds two different row shapes:
 *
 *  - AI plans (Study Planner "Smart" / "Material"): { day, title, tasks[], estimated_minutes }
 *  - Diagnostic plans (src/lib/studyPlan.ts):        { date, topic, subject, minutes, reason, priority, syllabusNodeId }
 *
 * The planner page only knew the first shape, so a diagnostic plan rendered as
 * a column of cards that said "DAY 1 … ~60 min" and nothing else: no title, no
 * tasks. This turns either shape into one view model so the page never has to
 * care which generator wrote the row.
 */

export interface PlanDayView {
  dayNumber: number;
  /** ISO date when the plan is dated (diagnostic plans), else null. */
  date: string | null;
  title: string;
  subject: string | null;
  tasks: string[];
  minutes: number;
  /** Why this day exists, e.g. "Scored 20% — start from fundamentals." */
  reason: string | null;
  priority: "critical" | "high" | "moderate" | null;
  /** Syllabus node for diagnostic days: lets us pull that topic's questions. */
  syllabusNodeId: string | null;
  completed: boolean;
}

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

export function normalizePlanDay(
  raw: unknown,
  index: number,
  taskToText: (t: unknown) => string
): PlanDayView {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const topic = str(o.topic);
  const subject = str(o.subject);
  const reason = str(o.reason);
  const title = str(o.title) ?? topic ?? `Day ${index + 1}`;
  const minutes = num(o.estimated_minutes) ?? num(o.minutes) ?? 60;

  let tasks = (Array.isArray(o.tasks) ? o.tasks : [])
    .map(taskToText)
    .map((t) => t.trim())
    .filter(Boolean);

  // Diagnostic days carry no task list; build a concrete one from the topic so
  // the card says what to actually do today.
  if (tasks.length === 0 && topic) {
    const where = subject ? `${subject} › ${topic}` : topic;
    tasks = [
      `Revise the core concepts of ${where} (${Math.round(minutes * 0.4)} min)`,
      `Solve previous year questions on ${topic} (${Math.round(minutes * 0.4)} min)`,
      `Note down mistakes and formulas to revisit (${Math.max(5, Math.round(minutes * 0.2))} min)`,
    ];
  }

  const priority = o.priority === "critical" || o.priority === "high" || o.priority === "moderate"
    ? o.priority
    : null;

  return {
    dayNumber: num(o.day) ?? index + 1,
    date: str(o.date),
    title,
    subject,
    tasks,
    minutes,
    reason,
    priority,
    syllabusNodeId: str(o.syllabusNodeId) ?? str(o.syllabus_node_id),
    completed: o.completed === true,
  };
}

/**
 * Official pages that publish each exam's past papers. Only the exam bodies'
 * own sites, so we never send students to a coaching site's copy.
 */
export function officialPapersLink(examTrackId: string | null | undefined): { label: string; url: string } | null {
  if (!examTrackId) return null;
  if (examTrackId.startsWith("gate")) {
    return { label: "GATE official past papers", url: "https://gate.iitkgp.ac.in/old_question_papers.html" };
  }
  if (examTrackId.startsWith("jee")) {
    return { label: "JEE Main official site (NTA)", url: "https://jeemain.nta.nic.in/" };
  }
  if (examTrackId.startsWith("neet")) {
    return { label: "NEET official site (NTA)", url: "https://neet.nta.nic.in/" };
  }
  return null;
}

export interface LessonCompletion {
  completed: number;
  total: number;
  /** 0–100, rounded down so 100% only ever means every lesson. */
  pct: number;
}

export function lessonCompletion(
  topics: { id: string; lesson_count?: number | null }[],
  progress: { topic_id?: string | null; completed_lessons?: unknown[] | null }[]
): LessonCompletion {
  const done = new Map(progress.map((p) => [p.topic_id, p.completed_lessons?.length ?? 0]));
  let completed = 0;
  let total = 0;
  for (const t of topics) {
    const lessons = Math.max(0, t.lesson_count ?? 0);
    total += lessons;
    // A course regenerated with fewer lessons can hold more ids than it has now.
    completed += Math.min(lessons, done.get(t.id) ?? 0);
  }
  return { completed, total, pct: total > 0 ? Math.floor((completed / total) * 100) : 0 };
}

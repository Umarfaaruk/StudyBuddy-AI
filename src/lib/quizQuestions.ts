export interface QuizQuestion {
  question: string;
  options: string[];
  /** 0-based index of the right option. */
  correct: number;
  explanation: string;
}

/**
 * Keep only questions that can be answered and marked. The model sometimes
 * sends `correct` as "2", or as a number no option has; such a question used to
 * be shown and then marked wrong whatever the student chose.
 */
export function validQuizQuestions(raw: unknown): QuizQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((q) => {
    if (!q || typeof q.question !== "string" || !q.question.trim()) return [];
    if (!Array.isArray(q.options) || q.options.length !== 4) return [];
    const correct = typeof q.correct === "string" && /^\d$/.test(q.correct.trim()) ? Number(q.correct) : q.correct;
    if (!Number.isInteger(correct) || correct < 0 || correct > 3) return [];
    return [{
      question: q.question,
      options: q.options.map(String),
      correct,
      explanation: typeof q.explanation === "string" ? q.explanation : "",
    }];
  });
}

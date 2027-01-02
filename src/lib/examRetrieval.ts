/**
 * EXAM CONTEXT RETRIEVAL  (Phase 2.4)
 * ===================================
 * Pulls the relevant syllabus entries and past questions into the model's
 * context so an answer is grounded in the real exam rather than open recall,
 * and returns citations so the grounding is visible to the student.
 *
 * Lexical (Postgres FTS) rather than vector search. Exam syllabi are
 * terminology-dense — a student asking about projectile motion uses the same
 * words the syllabus does — which is where lexical retrieval is strongest, and
 * it needs no embedding provider, no per-question cost, and no backfill on every
 * import. See migration 0006 for the full reasoning.
 *
 * Retrieval NEVER returns answers: `question_answers` is unreadable by any
 * browser role, and the retrieval function is SECURITY INVOKER, so it can only
 * surface what the student could already select.
 */

import { isPaperPointer } from "@/lib/pyq";
import { supabase } from "@/lib/supabase";

/** Words too common to narrow a search; they only add noise to an OR query. */
const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "if", "then", "of", "to", "in", "on",
  "for", "with", "is", "are", "was", "were", "be", "been", "how", "what", "why",
  "when", "where", "which", "who", "do", "does", "did", "can", "could", "would",
  "should", "i", "me", "my", "we", "you", "it", "this", "that", "these", "those",
  "please", "help", "explain", "solve", "question", "problem", "answer", "find",
  "calculate", "value", "given", "using", "from", "at", "by", "as", "not",
  "about", "detail", "detailed", "example", "tell", "describe", "define",
  "definition", "meaning", "give", "step", "brief", "short", "note",
]);

/**
 * Words that appear in many unrelated chapter names. Matching only one of them
 * says nothing about the topic: "python data types" shares just "data" with
 * "Data Link Layer and Switching".
 */
const GENERIC_WORDS = [
  "analysis", "application", "basic", "block", "body", "code", "computer", "concept",
  "control", "data", "design", "development", "effect", "element", "form", "function",
  "general", "growth", "information", "instruction", "language", "layer", "link",
  "machine", "management", "matter", "model", "movement", "nature", "number",
  "organisation", "organization", "path", "physical", "principle", "process",
  "product", "program", "programming", "property", "representation", "response",
  "state", "structure", "system", "theory", "time", "type", "unit", "work", "world",
];

/** Languages the syllabus covers under "programming" without naming them. */
const PROGRAMMING_LANGUAGES = new Set(["python", "java", "javascript", "typescript"]);

/** Cap terms so one pasted essay can't build a pathological tsquery. */
const MAX_TERMS = 12;
/** Questions quoted to the AI. */
const QUOTED_QUESTIONS = 3;
/** Syllabus entries cited, and how many to fetch so weak matches can be dropped first. */
const CITED_SYLLABUS = 3;
const SYLLABUS_FETCH_LIMIT = 15;
/** PYQs rank first and are mostly pointers, so fetch past them to find quotable ones. */
const QUESTION_FETCH_LIMIT = 30;

/**
 * Turn free text into a safe OR-joined tsquery.
 *
 * Every character that carries meaning to `to_tsquery` (& | ! : * ( ) ') is
 * stripped rather than escaped — the input is a student's prose, so no legitimate
 * query needs those operators, and stripping removes the injection surface
 * entirely instead of trying to neutralise it.
 *
 * OR, not AND: a question like "how do I solve projectile motion problems" would
 * have to match every term against a chapter literally named "Kinematics" under
 * AND semantics, and never would. Verified against the live database — the AND
 * form returns zero rows where the OR form correctly ranks Kinematics first.
 */
export function buildTsQuery(text: string): string {
  // Postgres stems "problems" to "problem" before matching, so a literal
  // stopword lookup would let the plural through and put a useless term in the
  // OR query. Compare a crudely de-pluralised form as well — but always EMIT
  // the original word, so "kinematics" is never mangled into "kinematic".
  const isStopword = (w: string) =>
    STOPWORDS.has(w) ||
    (w.endsWith("es") && STOPWORDS.has(w.slice(0, -2))) ||
    (w.endsWith("s") && STOPWORDS.has(w.slice(0, -1)));

  const terms = (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !isStopword(w));

  if (terms.some((w) => PROGRAMMING_LANGUAGES.has(w))) terms.unshift("programming");

  return [...new Set(terms)].slice(0, MAX_TERMS).join(" | ");
}

/**
 * Whether two words are forms of one word ("program" / "programming"). Loose on
 * purpose: Postgres has already matched the row by proper stemming.
 */
function sameWord(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  const needed = Math.min(shorter, Math.max(4, shorter - 3));
  return a.slice(0, needed) === b.slice(0, needed);
}

/**
 * Keep the rows that are really about the question, best match first.
 *
 * The search is an OR over the question's words, so it also returns rows that
 * share a single everyday word. A row stays when it matches a specific word, at
 * least two words, or every word of its (short) name.
 */
export function keepRelevant<T>(rows: T[], tsQuery: string, textOf: (row: T) => string): T[] {
  const terms = tsQuery.split(" | ").filter(Boolean);
  return rows
    .map((row) => {
      const words = [...new Set(textOf(row).toLowerCase().split(/[^a-z0-9]+/))]
        .filter((w) => w && !STOPWORDS.has(w));
      const matched = terms.filter((t) => words.some((w) => sameWord(t, w)));
      const specific = matched.some((t) => !GENERIC_WORDS.some((g) => sameWord(t, g)));
      const wholeName = words.length > 0 && words.every((w) => terms.some((t) => sameWord(t, w)));
      return { row, score: matched.length, keep: specific || matched.length >= 2 || wholeName };
    })
    .filter((r) => r.keep)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.row);
}

export interface SyllabusCitation {
  id: string;
  name: string;
  code: string;
  subject: string | null;
  content: string | null;
}

export interface QuestionCitation {
  id: string;
  question_text: string;
  topic: string | null;
  is_pyq: boolean;
  pyq_year: number | null;
  pyq_session: string | null;
}

export interface ExamContext {
  /** Formatted block to append to the system prompt. Empty when nothing matched. */
  contextText: string;
  syllabus: SyllabusCitation[];
  /** Every question found, for lists of practice questions. */
  questions: QuestionCitation[];
  /** The questions quoted to the AI: the only ones an answer may cite. */
  quoted: QuestionCitation[];
  /** True when at least one source was retrieved. */
  grounded: boolean;
}

export const EMPTY_EXAM_CONTEXT: ExamContext = {
  contextText: "", syllabus: [], questions: [], quoted: [], grounded: false,
};

/**
 * Retrieve grounding context for a student's question.
 *
 * Never throws: grounding is an enhancement, and a retrieval failure must
 * degrade to an ungrounded answer rather than break the tutor entirely.
 */
export async function retrieveExamContext(
  examTrackId: string | null | undefined,
  question: string
): Promise<ExamContext> {
  if (!examTrackId) return EMPTY_EXAM_CONTEXT;

  const tsQuery = buildTsQuery(question);
  if (!tsQuery) return EMPTY_EXAM_CONTEXT;

  try {
    const { data, error } = await supabase.rpc("search_exam_context", {
      p_exam_track_id: examTrackId,
      p_query: tsQuery,
      p_syllabus_limit: SYLLABUS_FETCH_LIMIT,
      p_question_limit: QUESTION_FETCH_LIMIT,
    });
    if (error) throw error;

    const syllabus = keepRelevant(
      (data?.syllabus ?? []) as SyllabusCitation[],
      tsQuery,
      (s) => `${s.name} ${s.content ?? ""}`
    ).slice(0, CITED_SYLLABUS);
    const questions = (data?.questions ?? []) as QuestionCitation[];
    if (syllabus.length === 0 && questions.length === 0) return EMPTY_EXAM_CONTEXT;

    // A pointer to an official paper holds no question text, so the AI cannot
    // have used it and it must not be cited as a source.
    const quoted = keepRelevant(
      questions.filter((q) => !isPaperPointer(q.question_text)),
      tsQuery,
      (q) => q.question_text
    ).slice(0, QUOTED_QUESTIONS);

    return {
      syllabus,
      questions,
      quoted,
      grounded: syllabus.length > 0 || quoted.length > 0,
      contextText: formatContext(syllabus, quoted),
    };
  } catch (err) {
    console.error("[examRetrieval] retrieval failed:", err);
    return EMPTY_EXAM_CONTEXT;
  }
}

/** Render retrieved rows into the block the prompt expects. */
function formatContext(
  syllabus: SyllabusCitation[],
  questions: QuestionCitation[]
): string {
  const parts: string[] = [];

  if (syllabus.length > 0) {
    parts.push(
      "SYLLABUS ENTRIES:\n" +
        syllabus
          .map((s) => {
            const path = s.subject ? `${s.subject} › ${s.name}` : s.name;
            // Chapter names alone are thin grounding; include prose when the
            // node has it, trimmed so one long entry can't crowd out the rest.
            const body = s.content?.trim()
              ? `\n    ${s.content.trim().slice(0, 600)}`
              : "";
            return `  - ${path}${body}`;
          })
          .join("\n")
    );
  }

  if (questions.length > 0) {
    parts.push(
      "PAST / BANK QUESTIONS ON THIS TOPIC:\n" +
        questions
          .map((q) => {
            const origin = q.is_pyq
              ? `${q.pyq_year ?? "previous year"}${q.pyq_session ? ` ${q.pyq_session}` : ""}`
              : "practice bank";
            const topic = q.topic ? `, ${q.topic}` : "";
            return `  - (${origin}${topic}) ${q.question_text.slice(0, 400)}`;
          })
          .join("\n")
    );
  }

  return parts.join("\n\n");
}

/** Short human-readable citation labels for the UI. */
export function citationLabels(ctx: Pick<ExamContext, "syllabus" | "quoted">): string[] {
  return [
    ...ctx.syllabus.map((s) => (s.subject ? `${s.subject} › ${s.name}` : s.name)),
    ...ctx.quoted
      .filter((q) => q.is_pyq && !isPaperPointer(q.question_text))
      .map((q) => `${q.pyq_year ?? "PYQ"}${q.pyq_session ? ` ${q.pyq_session}` : ""}`),
  ];
}

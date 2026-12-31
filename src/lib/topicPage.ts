/**
 * PUBLIC TOPIC PAGES (/learn/<track>/<subject>/<chapter>)
 *
 * Shared by the page itself (TopicPage.tsx) and by the build step that writes
 * the same page as static HTML (scripts/generate-seo.mjs), so a crawler and a
 * visitor always get the same content. Keep this file free of browser and
 * Supabase imports: the build bundles it for Node.
 */
import { PAPER_POINTER_PREFIX, isOfficialSource, isPaperPointer } from "./pyq";

/** Questions listed on one page. Enough to be useful, short enough to scan. */
export const TOPIC_QUESTION_LIMIT = 10;

/** id of the <script type="application/json"> the build puts in each page. */
export const TOPIC_DATA_ID = "topic-data";

export interface TopicQuestion {
  text: string;
  /** Empty for numerical questions and for official paper links. */
  options: string[];
  /** Set only for a previous year question: the official paper. */
  paperUrl: string | null;
}

export interface TopicData {
  chapter: string;
  subject: string;
  trackName: string;
  trackId: string;
  questionCount: number;
  questions: TopicQuestion[];
  siblings: { name: string; path: string }[];
}

export interface TopicQuestionRow {
  question_text: string;
  options: unknown;
  source: string | null;
}

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function topicPath(trackId: string, subject: string | null | undefined, chapter: string): string {
  return `/learn/${slugify(trackId)}/${slugify(subject ?? "general")}/${slugify(chapter)}`;
}

function toTopicQuestion(row: TopicQuestionRow): TopicQuestion {
  if (isPaperPointer(row.question_text)) {
    // "Solve this from the official paper: GATE 2026, ... .\nTopic: X". The page
    // is already about X, and the stored options are only "Option A" to "D".
    const text = row.question_text.slice(PAPER_POINTER_PREFIX.length).split("\n")[0].trim().replace(/\.$/, "");
    return { text, options: [], paperUrl: isOfficialSource(row.source) ? row.source : null };
  }
  const options = Array.isArray(row.options)
    ? row.options.map((o) => String((o as { text?: unknown } | null)?.text ?? "")).filter(Boolean)
    : [];
  return { text: row.question_text, options, paperUrl: null };
}

/** Questions readable on the page come first, then links to official papers. */
export function topicQuestions(rows: TopicQuestionRow[]): TopicQuestion[] {
  const own = rows.filter((r) => !isPaperPointer(r.question_text));
  const papers = rows.filter((r) => isPaperPointer(r.question_text));
  return [...own, ...papers].slice(0, TOPIC_QUESTION_LIMIT).map(toTopicQuestion);
}

/** The data the build embedded, when it belongs to the page being shown. */
export function parseTopicData(json: string | null | undefined, path: string): TopicData | undefined {
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as { path?: string; data?: TopicData };
    return parsed.path === path.replace(/\/+$/, "") ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
